import io
import warnings
import cloudinary
import cloudinary.uploader
from PIL import Image as PILImage, ImageOps, UnidentifiedImageError
from fastapi import APIRouter, Depends, HTTPException, UploadFile, File
from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from app.core.config import settings
from app.core.db import get_db
from app.core.security import verified_user, limit
from app.models.entities import Listing, Image, Estimate, uid
from app.schemas.inputs import EstimateRequest
from app.services.market import require_record, image_public, estimate_public
from app.services.estimates import fingerprint, item_fingerprint, volatile_item, generate_estimate, validate_estimate_privacy

router = APIRouter(tags=["Images and price estimates"])
MAX_UPLOAD = 8 * 1024 * 1024
PILImage.MAX_IMAGE_PIXELS = 25000000
cloudinary.config(cloud_name=settings.cloudinary_cloud_name,
                  api_key=settings.cloudinary_api_key, api_secret=settings.cloudinary_api_secret,
                  secure=True)


def compress_image(raw):
    try:
        with warnings.catch_warnings():
            warnings.simplefilter("error", PILImage.DecompressionBombWarning)
            with PILImage.open(io.BytesIO(raw)) as image:
                if image.format not in ("JPEG", "PNG", "WEBP"):
                    raise HTTPException(422, "Upload a JPEG, PNG, or WebP image.")
                image.load()
                image = ImageOps.exif_transpose(image).convert("RGB")
                image.thumbnail((1600, 1600))
                output = io.BytesIO()
                image.save(output, format="WEBP", quality=82)
                output.seek(0)
                return output
    except (UnidentifiedImageError, OSError, PILImage.DecompressionBombError, PILImage.DecompressionBombWarning):
        raise HTTPException(422, "This image is invalid or exceeds 25 megapixels.")


@router.get("/images")
def unattached(user=Depends(verified_user), db=Depends(get_db)):
    return [image_public(row) for row in db.scalars(select(Image).where(Image.owner_id == user.id, Image.listing_id.is_(None), Image.wanted_id.is_(None), Image.avatar_user_id.is_(None)))]


@router.post("/images", status_code=201)
def upload(file: UploadFile = File(...), user=Depends(verified_user), db=Depends(get_db)):
    limit(db, "upload", user.id, 30)
    if file.content_type not in ("image/jpeg", "image/png", "image/webp"):
        raise HTTPException(422, "Upload a JPEG, PNG, or WebP image.")
    raw = file.file.read(MAX_UPLOAD + 1)
    if len(raw) > MAX_UPLOAD:
        raise HTTPException(422, "Each photo must be 8 MB or smaller.")
    compressed = compress_image(raw)
    if not all((settings.cloudinary_cloud_name, settings.cloudinary_api_key, settings.cloudinary_api_secret)):
        raise HTTPException(503, "Photo uploads require Cloudinary credentials. You can publish without photos for the local demo.")
    try:
        result = cloudinary.uploader.upload(compressed, resource_type="image", public_id="agorap2p/" + uid(),
            overwrite=False, eager=[{"width": 480, "height": 360, "crop": "limit", "format": "webp"}])
    except cloudinary.exceptions.Error:
        raise HTTPException(503, "Photo upload failed. Try again later.")
    image = Image(owner_id=user.id, url=result["secure_url"], thumbnail_url=result["eager"][0]["secure_url"],
                  public_id=result["public_id"], asset_id=result["asset_id"], width=result["width"],
                  height=result["height"], bytes=result["bytes"])
    db.add(image)
    db.flush()
    return image_public(image)


@router.delete("/images/{image_id}")
def delete_image(image_id: str, user=Depends(verified_user), db=Depends(get_db)):
    image = require_record(db, Image, image_id, lock=True)
    if image.owner_id != user.id:
        raise HTTPException(403, "You can only delete your own photos.")
    if image.listing_id or image.wanted_id or image.avatar_user_id:
        raise HTTPException(409, "Remove the photo from its listing, wanted post, or profile and save before deleting the stored image.")
    try:
        result = cloudinary.uploader.destroy(image.public_id, resource_type="image", invalidate=True)
        if result.get("result") not in ("ok", "not found"):
            raise HTTPException(503, "Cloudinary could not delete the image. Try again later.")
    except cloudinary.exceptions.Error:
        raise HTTPException(503, "Cloudinary could not delete the image. Try again later.")
    db.delete(image)
    return {"message": "Photo deleted from Cloudinary."}


@router.post("/estimates")
def estimate(data: EstimateRequest, user=Depends(verified_user), db=Depends(get_db)):
    if data.listing_id:
        listing = require_record(db, Listing, data.listing_id)
        if listing.seller_id != user.id:
            raise HTTPException(403, "Only the seller can estimate this listing.")
    validate_estimate_privacy(data, user)
    key = fingerprint(data)
    cached = db.scalar(select(Estimate).where(Estimate.owner_id == user.id, Estimate.fingerprint == key))
    if cached:
        return estimate_public(cached)
    limit(db, "estimate", user.id, 5)
    result = generate_estimate(data)
    volatile = volatile_item(data) and data.reference_price is None
    if volatile:
        result.confidence = "low"
    # Two identical in-flight calls may finish together. Keep one cached result.
    db.execute(insert(Estimate).values(id=uid(), owner_id=user.id, fingerprint=key, item_fingerprint=item_fingerprint(data), volatile=volatile, **result.model_dump())
               .on_conflict_do_nothing(index_elements=[Estimate.owner_id, Estimate.fingerprint]))
    stored = db.scalar(select(Estimate).where(Estimate.owner_id == user.id, Estimate.fingerprint == key))
    return estimate_public(stored)
