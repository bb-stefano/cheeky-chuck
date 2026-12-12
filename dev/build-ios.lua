-- App Store build for CoronaBuilder: signed with the "iOS Team Store Provisioning Profile: com.jocogiant.cheekychuck"
-- of Bubbleye Limited (MHFS8A4GGU), which Xcode creates and keeps in ~/Library/Developer/Xcode/UserData/Provisioning Profiles
-- (find the file by that name). Usage: sh dev/package-ios.sh <profile.mobileprovision> (it fills in this file's paths).
local profile = os.getenv('CC_IOS_PROFILE')
return {
  platform = 'ios',
  appName = 'Cheeky Chuck',
  appVersion = '1.6',
  dstPath = os.getenv('CC_IOS_OUT'),
  projectPath = '/Users/stefano/work/games/cheeky-chuck/game',
  certificatePath = profile,
  targetDevice = 'iPhone/iPad',
}
