# App Store listing

The App Store entry mirrors the Play listing (`store-listing.md`). Limits: name 30, subtitle 30, promotional text 170, keywords 100 characters (comma-separated, no spaces after commas). App Store search reads the name, subtitle and keywords; a word already in the name or subtitle is wasted in the keywords. No other brands' names (no "Tamagotchi", "Talking Tom").

## App information
- Bundle ID: `com.jocogiant.cheekychuck` (the same as the Android app). SKU: `cheekychuck`.
- Primary category: Games > Simulation. Secondary: Games > Casual.
- Support URL: https://jocogiant.com/ (shows support@jocogiant.com). Marketing URL: https://cheekychuck.jocogiant.com
- Privacy policy URL: https://cheekychuck.jocogiant.com/privacy/
- Copyright: 2026 Bubbleye Limited
- Price: free. Availability: every country except mainland China, where a game needs a government approval number (ISBN).

## English (U.S.)
- Name: Cheeky Chuck: Virtual Pet Game
- Subtitle: Tickle, poke and shake Chuck
- Promotional text: Chuck is back, redrawn in HD. Tickle him, poke him, shake your phone and find every one of his cheeky reactions. Free, offline, no in-app purchases.
- Keywords: funny,boy,talking,tickle,giggle,prank,friend,cartoon,silly,reaction,pocket,offline,fun,kids
- Description: the Play full description, with one change: the last line "Download Cheeky Chuck for free…" is a call to action that reads oddly on the App Store; end on the line before it. App Store Connect refuses the ★ character, so the list lines start with "- " (the • lines too).

## Age rating answers
As on Play (Google Play 7+, PEGI 7):
- Cartoon or fantasy violence: Frequent or intense (poking, punching and slapping Chuck; childlike cartoon style, no blood).
- Profanity or crude humor: Infrequent or mild (belching and flatulence sounds).
- User-generated content: Yes (the public photo gallery). Messaging: No. In-app purchases: No. Gambling, contests, web access: No.
- Made for Kids: No (accounts and a public gallery). Result: 13+ (12+ in Vietnam and Brazil).

## App Privacy answers
Mirrors the Play Data safety form; nothing is used to track.
- Contact info > Email address: app functionality (the optional account). Linked.
- User content > Photos: app functionality (photos shared to the gallery). Linked.
- Usage data > Product interaction, and Identifiers > Device ID (the random analytics id, not the advertising id): analytics, can be switched off. Not linked.
Account deletion: in the game and at https://cheekychuck.jocogiant.com/delete-account/

## App Review sign-in
The Play reviewer account (playreview@jocogiant.com, password in `keys/play-review-account.txt`) works for Apple's reviewers too; the game plays fully without it.

## Screenshots
New captures at App Store sizes (the Play set is 1080x1920): iPhone 6.9" 1320x2868 (or 1290x2796).

## Before submitting
- The public gallery needs a way to report a photo and to block a player, and a way for us to remove photos (App Review guideline 1.2, user-generated content). Without them the app is likely to be rejected.
- An iOS build: CoronaBuilder can build for iOS, which needs the Apple Distribution certificate and a provisioning profile for `com.jocogiant.cheekychuck`.
