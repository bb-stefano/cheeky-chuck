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
"Sign-in required" is unticked: the game plays fully without an account, and the gallery's Report and Hide this player work without one. The review notes start by saying so.

## App Review notes
Paste into the version's App Review Information > Notes:

> Photos taken with the in-game camera are emailed to a friend and published in the public gallery at https://cheekychuck.jocogiant.com/gallery. The app itself never shows other players' photos. Under every gallery photo there is "Report" (the photo is hidden at once and our moderator gets it to review, restore or delete) and "Hide this player" (hides all of that player's photos). Every email has an unsubscribe link that stops all further photos to that address. Contact: contact@jocogiant.com. Accounts can be deleted in the game (Settings > accounts page > Delete account), which removes the player's photos.

## Screenshots
New captures at App Store sizes (the Play set is 1080x1920): iPhone 6.9" 1320x2868 (or 1290x2796).

## Before submitting
- Deploy the server and site with the gallery's Report and Hide this player (server/moderation.mjs, App Review guideline 1.2), so they are live when the reviewer looks.
- The iOS build: `sh dev/package-ios.sh <profile> upload` builds, signs and uploads it (see the script's header for what it works around). The profile is "iOS Team Store Provisioning Profile: com.jocogiant.cheekychuck" in ~/Library/Developer/Xcode/UserData/Provisioning Profiles; Xcode makes it on any `-allowProvisioningUpdates` export for that bundle ID. Version 1.6, build number set by CoronaBuilder from the date. The app icon is `game/Images.xcassets` (from `art/icon/icon.png`); the launch screen is `game/LaunchScreen.storyboardc`, compiled from `art/ios/LaunchScreen.storyboard` with `xcrun ibtool --compile`.
