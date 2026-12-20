import unittest

from bootstrap_merchant import merchant_claims


class MerchantClaimsTests(unittest.TestCase):
    def test_preserves_other_claims(self):
        self.assertEqual(merchant_claims({"existing": "value"}, True, False),
                         {"existing": "value", "role": "authenticated", "merchant": True})

    def test_rejects_unverified_or_disabled_accounts(self):
        for verified, disabled in [(False, False), (True, True)]:
            with self.assertRaises(ValueError):
                merchant_claims({}, verified, disabled)
