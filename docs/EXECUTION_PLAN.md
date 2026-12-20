# Execution plan

The [starter pack](starter-pack/) is the product specification. Its day-one
pilot prioritizes merchant sharing, truthful generation status and zero billing.
The [status matrix](STARTER_STATUS.md) records release gates.

## Architecture

React and TypeScript run as a Vite static application. Firebase Authentication
and Firestore in `arewaah` provide identity and catalog metadata. Supabase Free
stores merchant garment images with Firebase identity and UID-scoped policies.
The browser keeps customer photos in memory until an explicitly consented
inference request. A separate Python API provides bounded jobs and image
validation. Its renderer is disabled until a verified implementation passes the
release gates. No paid provider or separate Node backend is used.

## Sequence

1. Review the repository, blueprint and branding. Preserve Git history.
2. Implement localized routes, merchant authorization, catalog, links and QR.
3. Test ownership and revocation in emulators. Configure approved cloud services.
4. Implement camera/photo preparation, style options, showroom and information pages.
5. Build the private inference API, mask research and protected-pixel checks.
6. Benchmark a real supported render on authorized compute. Review masks and
   quality before connecting any renderer.
7. Approve a specific verified merchant and a controlled live upload/link test.
8. Review Hosting configuration and obtain explicit deployment approval.
9. Test the hosted link on a separate device, document evidence and release gates.

The research Space requires eligible Hugging Face hosting. The visible account
was newly verified and the creation form disabled Gradio without a paid plan.
The free ZeroGPU documentation requires an account older than 30 days. No
subscription, credits or paid compute were activated. Keep the local research
files ready and revisit eligibility later.
