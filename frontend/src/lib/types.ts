export type Rating = { average: number | null; count: number };
export type Person = {
  id: string;
  username: string;
  display_name: string;
  university: string;
  avatar_thumbnail_url: string | null;
  avatar_image_id?: string | null;
  bio?: string;
  verified: boolean;
  seed_data: boolean;
  ratings: { buyer: Rating; seller: Rating };
};
export type SessionUser = Omit<Person, "ratings" | "seed_data"> & {
  email: string;
  contact_method: string;
  contact_value: string;
};
export type Photo = {
  id: string;
  url: string;
  thumbnail_url: string;
  width: number;
  height: number;
};
export type Estimate = {
  confidence: "low" | "medium" | "high";
  factors: string[];
  volatile: boolean;
  created_at: string;
  id: string;
  low: number;
  high: number;
  explanation: string;
  label: string;
};
export type Listing = {
  can_request?: boolean;
  can_withdraw?: boolean;
  requires_profile_contact?: boolean;
  request_status?: "pending" | "withdrawn" | "selected" | "closed" | null;
  deal_guidance?: { title: string; message: string; copy_value: string | null };
  id: string;
  title: string;
  description: string;
  category: string;
  condition: string;
  pickup_note: string;
  kind: "negotiable" | "auction";
  price: number;
  minimum_increment: number | null;
  ends_at: string | null;
  status: string;
  current_price: number;
  highest_bid: number | null;
  has_bids: boolean;
  seed_data: boolean;
  seller: Person;
  images: Photo[];
  estimate: Estimate | null;
  transaction_ids: string[];
  contact_method?: string;
  contact_value?: string;
};
export type Wanted = {
  images: Photo[];
  id: string;
  title: string;
  description: string;
  category: string;
  budget: number | null;
  status: "open" | "closed";
  owner: Person;
  seed_data: boolean;
  created_at: string;
  contact_method?: string;
  contact_value?: string;
};
export type PageResult<T> = {
  items: T[];
  total: number;
  page: number;
  page_size: number;
};
export type Bid = {
  id: string;
  amount: number;
  created_at: string;
  bidder: Person;
};
export type Contact = { method: string; value: string };
export type Transaction = {
  next_action: NextAction;
  waiting_on: string | null;
  current_step: string;
  timeline: { label: string; state: "completed" | "current" | "upcoming"; timestamp: string | null }[];
  id: string;
  status: string;
  price: number;
  seller_confirmed: boolean;
  buyer_confirmed: boolean;
  listing: Listing;
  seller: Person;
  buyer: Person;
  seller_contact: Contact;
  buyer_contact: Contact;
  reviews: { author_id: string; rating: number; body: string }[];
};
export type Profile = Person & {
  listings: Listing[];
  wanted_posts: Wanted[];
  completed_sold: number;
  completed_bought: number;
  contact_method?: string;
  contact_value?: string;
  transactions: {
    id: string;
    title: string;
    price: number;
    status: string;
    other_party: Person;
  }[];
  reviews: {
    id: string;
    rating: number;
    body: string;
    role: string;
    author: Person;
    listing_id: string;
    created_at: string;
  }[];
};
export type Config = {
  dev_mode: boolean;
  domains: string[];
  categories: string[];
  conditions: string[];
};
export type NextAction = { message: string; button: string | null; target: string | null };
export type ActionInbox = {
  count: number;
  items: { type: string; title: string; link: string; transaction_id: string | null }[];
};
export type Deal = {
  id: string;
  transaction_id: string | null;
  title: string;
  link: string;
  price: number | null;
  status: string;
  other_party: Person | null;
  current_step: string;
  next_action: NextAction;
  waiting_on: string | null;
};
export type Deals = { count: number; groups: { action_needed: Deal[]; in_progress: Deal[]; done: Deal[] } };
