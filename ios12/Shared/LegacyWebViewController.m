#import "LegacyWebViewController.h"
#import <WebKit/WebKit.h>
#import <CoreLocation/CoreLocation.h>

@interface LegacyWebViewController () <WKNavigationDelegate, CLLocationManagerDelegate>
@property (nonatomic, strong) WKWebView *webView;
@property (nonatomic, strong) CLLocationManager *location;
@property (nonatomic, assign) BOOL wantsLocation;
@end

@implementation LegacyWebViewController

- (void)viewDidLoad {
    [super viewDidLoad];
    self.view.backgroundColor = [UIColor colorWithRed:0.027 green:0.078 blue:0.055 alpha:1];

    WKWebViewConfiguration *config = [[WKWebViewConfiguration alloc] init];
    config.allowsInlineMediaPlayback = YES;
    if ([config.preferences respondsToSelector:@selector(setJavaScriptEnabled:)]) {
        config.preferences.javaScriptEnabled = YES;
    }
    self.webView = [[WKWebView alloc] initWithFrame:self.view.bounds configuration:config];
    self.webView.autoresizingMask = UIViewAutoresizingFlexibleWidth | UIViewAutoresizingFlexibleHeight;
    self.webView.navigationDelegate = self;
    self.webView.scrollView.bounces = NO;
    if (@available(iOS 11.0, *)) {
        self.webView.scrollView.contentInsetAdjustmentBehavior = UIScrollViewContentInsetAdjustmentNever;
    }
    NSString *tag = [[NSBundle mainBundle] objectForInfoDictionaryKey:@"NXUserAgent"];
    if (tag.length == 0) tag = @"NexusLegacy/12";
    self.webView.customUserAgent = [NSString stringWithFormat:@"Mozilla/5.0 (iPhone; CPU iPhone OS 12_5_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/12.1.2 Mobile/15E148 Safari/604.1 %@", tag];
    [self.view addSubview:self.webView];

    NSString *start = [[NSBundle mainBundle] objectForInfoDictionaryKey:@"NXStartURL"];
    if (start.length == 0) start = @"https://nexusproject.cc/legacy/nexus";
    NSURL *url = [NSURL URLWithString:start];
    if (url) [self.webView loadRequest:[NSURLRequest requestWithURL:url]];

    NSNumber *needs = [[NSBundle mainBundle] objectForInfoDictionaryKey:@"NXNeedsLocation"];
    self.wantsLocation = needs.boolValue;
    if (self.wantsLocation) {
        self.location = [[CLLocationManager alloc] init];
        self.location.delegate = self;
        self.location.desiredAccuracy = kCLLocationAccuracyNearestTenMeters;
        self.location.distanceFilter = 15;
        [self.location requestWhenInUseAuthorization];
        [self.location startUpdatingLocation];
    }
}

- (void)pushLocation:(CLLocation *)location {
    if (!location) return;
    double heading = location.course >= 0 ? location.course : 0;
    double speed = location.speed >= 0 ? location.speed : 0;
    NSString *headingJSON = location.course >= 0 ? [NSString stringWithFormat:@"%f", heading] : @"null";
    NSString *speedJSON = location.speed >= 0 ? [NSString stringWithFormat:@"%f", speed] : @"null";
    NSString *js = [NSString stringWithFormat:
        @"window.__wumpLoc={lat:%f,lng:%f,acc:%f,hdg:%@,spd:%@};if(window.__wumpLocUpdate){window.__wumpLocUpdate();}",
        location.coordinate.latitude,
        location.coordinate.longitude,
        location.horizontalAccuracy,
        headingJSON,
        speedJSON];
    [self.webView evaluateJavaScript:js completionHandler:nil];
}

- (void)locationManager:(CLLocationManager *)manager didUpdateLocations:(NSArray<CLLocation *> *)locations {
    (void)manager;
    [self pushLocation:locations.lastObject];
}

- (void)locationManager:(CLLocationManager *)manager didChangeAuthorizationStatus:(CLAuthorizationStatus)status {
    (void)manager;
    if (status == kCLAuthorizationStatusAuthorizedWhenInUse || status == kCLAuthorizationStatusAuthorizedAlways) {
        [self.location startUpdatingLocation];
    }
}

- (UIStatusBarStyle)preferredStatusBarStyle {
    return UIStatusBarStyleLightContent;
}

@end
