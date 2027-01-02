-- Idempotent migration: Admin-editable About Us & Legal Policies single page
-- Sections displayed on /about (controlled individually via is_visible toggle).

BEGIN;

CREATE TABLE IF NOT EXISTS public.site_info_sections (
  key text PRIMARY KEY,
  title text NOT NULL,
  content text NOT NULL DEFAULT '',
  is_visible boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.site_info_sections ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'site_info_sections'
      AND policyname = 'Public can read visible site info sections'
  ) THEN
    CREATE POLICY "Public can read visible site info sections"
      ON public.site_info_sections
      FOR SELECT
      TO anon, authenticated
      USING (is_visible = true);
  END IF;
END $$;

GRANT SELECT ON public.site_info_sections TO anon, authenticated;
GRANT ALL ON public.site_info_sections TO service_role;

DROP TRIGGER IF EXISTS trg_site_info_sections_updated_at ON public.site_info_sections;
CREATE TRIGGER trg_site_info_sections_updated_at
  BEFORE UPDATE ON public.site_info_sections
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

INSERT INTO public.site_info_sections (key, title, content, is_visible, sort_order)
VALUES
  (
    'our_story',
    'Our Story',
    E'Welcome to Pets & Human — a health and wellness store crafted for pets and the people who care for them.\n\nWe bring together thoughtful pet nutrition, calm everyday accessories, and wholesome dry fruits, nuts, and spices under one trusted roof. Every item on our shelf is chosen with care for freshness, quality, and honest everyday value — delivered directly to your doorstep.\n\nOperated by PETS N HUMAN (GST: 33AAFPA6219E1ZC), Mylapore, Chennai, Tamil Nadu, India.',
    true,
    1
  ),
  (
    'privacy_policy',
    'Privacy Policy',
    E'Effective Date: December 2026 · Entity: PETS N HUMAN (GST: 33AAFPA6219E1ZC), Mylapore, Chennai, Tamil Nadu, India\n\n1. Information We Collect\nWhen you browse, register an account, save pet profiles, or place an order on Pets & Human, we collect your name, email address, phone number, delivery address, optional pet profile preferences, and order history.\n\n2. Payment Security\nOnline payments are processed securely by Razorpay. Pets & Human never stores your debit/credit card numbers, CVV, UPI PIN, or netbanking credentials on our servers. We store only payment reference identifiers (such as Razorpay Order ID and Payment ID) to confirm your order, generate invoices, and handle refunds.\n\n3. How We Use Your Data\n- Fulfilling and delivering your pet and wellness orders.\n- Providing GST-ready PDF invoices and order status updates.\n- Personalizing optional pet product recommendations.\n- Sending essential account security and support notifications.\n\n4. Data Sharing & Storage\nWe do not sell or rent customer personal data to third parties. Information is shared solely with trusted infrastructure and fulfillment partners (such as Razorpay for payments, Supabase for encrypted database/storage hosting, Resend for transactional emails, and courier partners for delivery).\n\n5. Your Rights & Contact\nYou may review or update your delivery details and pet profiles anytime from your Account page. To request data deletion or ask privacy questions, contact us at petsandhuman04@gmail.com or call +91 75500 86905.',
    true,
    2
  ),
  (
    'terms_and_conditions',
    'Terms & Conditions',
    E'Effective Date: December 2026 · Operated by PETS N HUMAN (GST: 33AAFPA6219E1ZC), Mylapore, Chennai, Tamil Nadu, India\n\n1. Online Orders & Pricing\nAll prices listed on Pets & Human are in Indian Rupees (INR). Orders are confirmed only after successful online payment verification through Razorpay. Live stock quantities are verified at checkout to avoid overselling.\n\n2. Product Descriptions & Wellness Guidance\nProduct photographs, colors, and nutritional recommendations are presented carefully for guidance. Recommendation quiz picks do not constitute veterinary or medical advice; consult a qualified veterinarian or physician for specific health conditions.\n\n3. Delivery & Accuracy of Details\nCustomers are responsible for providing accurate recipient names, phone numbers, and delivery addresses. Dispatch and delivery timelines may vary depending on pincode and courier availability.\n\n4. Cancellations & Refunds\nPlease review our Cancellation & Refund Policy below for details on pre-dispatch cancellation and refund timelines. Goods once sold and shipped cannot be taken back unless damaged in transit or defective upon arrival.\n\n5. Governing Law & Support\nThese terms are governed by the laws of India, subject to the jurisdiction of courts in Chennai, Tamil Nadu. For questions, contact petsandhuman04@gmail.com or +91 75500 86905.',
    true,
    3
  ),
  (
    'cancellation_refund_policy',
    'Cancellation & Refund Policy',
    E'Effective Date: December 2026 · PETS N HUMAN (GST: 33AAFPA6219E1ZC), Mylapore, Chennai, Tamil Nadu, India\n\n1. Order Cancellation Window\nYou may cancel an order directly from your Account → Recent Orders page while its status is Placed or Confirmed (before the order has been shipped). Once an order is marked Shipped or Delivered, it can no longer be cancelled online.\n\n2. Refund Timeline (Razorpay)\nApproved full or partial refunds are initiated via Razorpay back to your original payment method (UPI, debit/credit card, netbanking, or wallet). Once processed, refunds typically reflect in your account within 5–7 business days, depending on your bank or UPI provider. You can track your refund status and Razorpay Refund ID directly inside your Account order card and updated invoice PDF.\n\n3. Returns & Damaged Items\nFor hygiene and food-safety reasons across pet nutrition, treats, and human wellness items, goods once sold cannot be taken back after delivery. However, if you receive a damaged, expired, or incorrect item, please contact us within 48 hours of delivery with your Bill No and a clear photo so we can arrange a prompt replacement or refund.\n\n4. Refund Support\nReach our support team anytime with your invoice number via phone +91 75500 86905, WhatsApp, or email at petsandhuman04@gmail.com.',
    true,
    4
  ),
  (
    'shipping_policy',
    'Shipping & Delivery Policy',
    E'Effective Date: December 2026 · Operated by PETS N HUMAN (GST: 33AAFPA6219E1ZC), Mylapore, Chennai - 600004, Tamil Nadu, India\n\n1. Order Dispatch Timeline\nAll confirmed and paid orders are carefully packed and dispatched within 1–2 business days (Monday – Saturday, excluding public holidays). Orders placed after 5:00 PM IST are processed on the next business day.\n\n2. Estimated Delivery Timelines\n- Chennai Local Deliveries: 1–3 business days\n- Rest of India: 3–7 business days\n\nRemote pincodes, weather disruptions, or courier peak periods may occasionally extend transit times slightly.\n\n3. Order Tracking & Status Updates\nYou can follow your order progress (Placed → Confirmed → Shipped → Delivered) anytime from your Account → Recent Orders dashboard. Courier tracking details and expected arrival days are shared once dispatched.\n\n4. Shipping Support & Damaged Parcels\nIf a parcel arrives damaged or tampered with, please capture a clear photo within 48 hours and reach us with your Bill No at +91 75500 86905 or petsandhuman04@gmail.com.',
    true,
    5
  )
ON CONFLICT (key) DO NOTHING;

COMMIT;
