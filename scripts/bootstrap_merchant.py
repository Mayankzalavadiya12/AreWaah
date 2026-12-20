"""Grant the existing AreWaah merchant claim to an explicitly approved UID."""
import argparse
import os

PROJECT_ID = "arewaah"


def merchant_claims(existing, email_verified, disabled):
    if disabled or not email_verified:
        raise ValueError("The account must be enabled and its email verified.")
    if (existing or {}).get("role", "authenticated") != "authenticated":
        raise ValueError("An existing role conflicts with the Supabase authenticated role.")
    return {**(existing or {}), "role": "authenticated", "merchant": True}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--uid", required=True)
    parser.add_argument("--confirm-uid")
    parser.add_argument("--apply", action="store_true")
    args = parser.parse_args()
    if args.apply and args.confirm_uid != args.uid:
        parser.error("--apply requires --confirm-uid matching the approved UID.")
    if not args.uid or len(args.uid) > 128:
        parser.error("Invalid UID.")
    if os.environ.get("FIREBASE_AUTH_EMULATOR_HOST"):
        parser.error("Unset FIREBASE_AUTH_EMULATOR_HOST for this live-project tool.")

    import firebase_admin
    from firebase_admin import auth

    app = firebase_admin.initialize_app(options={"projectId": PROJECT_ID})
    try:
        user = auth.get_user(args.uid, app=app)
        claims = merchant_claims(user.custom_claims, user.email_verified, user.disabled)
        if not args.apply:
            print("Dry run only. Verified account is eligible for the merchant claim.")
            return
        auth.set_custom_user_claims(args.uid, claims, app=app)
        print("Merchant claim assigned. Refresh the user's ID token.")
    finally:
        firebase_admin.delete_app(app)


if __name__ == "__main__":
    main()
