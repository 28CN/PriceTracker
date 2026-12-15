# Accounts

Credentials (passwords, emails) are kept privately by the owner, not in the repo. Ask the owner when you need them. Never commit or paste them.

## Website accounts (pricetracker-au.vercel.app)

| Account | Role | Used for |
| --- | --- | --- |
| Owner's real account | The owner's personal list | Not for testing. Do not change its data. |
| QA tester account | Throwaway test account | Signed-in local tests (scripts/local-test.sh e2e --signed) and manual checks. |
| demo-shop | Read-only sample list behind "View example" | Public demo. Read-only. |
| snack-sam-test | Persona: junk-food fan. Cola, soft drinks, chips, energy drinks. Mobile 390x844, sloppy habits: mixed-case category names, leaves items uncategorised, taps around. | Persona testing on production |
| veggie-vera-test | Persona: vegetarian. Fruit and vegetables. Desktop 1440x900, careful: tidy categories, sets Goals, renames. Uses Chinese category names (水果, 蔬菜). | Persona testing on production |
| bubs-bella-test | Persona: toddler parent. Nappies, formula, wipes, toddler toys. Mobile 390x844, careful, compares Coles vs Chemist Warehouse. | Persona testing on production |
| diecast-dan-test | Persona: die-cast collector + DIY. Hot Wheels / Matchbox at Kmart, Target, Toyworld, Coles; Bunnings tools and garden. Desktop 1366x850, medium care, uses Picked for you and Add to existing. | Persona testing on production |

The four persona accounts were created on 14 Dec 2026 through the normal /register page (username + password only). Usernames end in -test so they are recognisable as test accounts. All four are currently in use for production persona testing.

Known persona test-data slips: bella's Chemist Warehouse nappy link is the Size 5 jumbo pack; dan's Makita Bunnings URL was guessed. See HANDOFF.md.

## Platform accounts

| Platform | Identifier |
| --- | --- |
| GitHub | Repo owner 28CN (28CN/PriceTracker) |
| Vercel | Team shingsino-2481s-projects, project pricetracker-au (Hobby) |
| Supabase | Project id yvvreaqbxzcemvgimbpa |
