#import "AppDelegate.h"
#import "LegacyWebViewController.h"

@implementation AppDelegate

- (BOOL)application:(UIApplication *)application didFinishLaunchingWithOptions:(NSDictionary *)launchOptions {
    (void)application;
    (void)launchOptions;
    self.window = [[UIWindow alloc] initWithFrame:[UIScreen mainScreen].bounds];
    self.window.backgroundColor = [UIColor colorWithRed:0.027 green:0.078 blue:0.055 alpha:1];
    self.window.rootViewController = [[LegacyWebViewController alloc] init];
    [self.window makeKeyAndVisible];
    return YES;
}

@end
