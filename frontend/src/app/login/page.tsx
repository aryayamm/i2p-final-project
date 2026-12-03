import { AuthForm } from "@/components/auth-form";
import { AccountArt } from "@/components/account-art";
export default function Page() {
  return <div className="login-v21 account-split">
    <div className="login-form-panel"><AuthForm mode="login" /></div>
    <AccountArt />
  </div>;
}
