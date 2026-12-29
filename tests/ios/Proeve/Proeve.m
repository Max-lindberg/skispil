// Vend telefonen, brug to tommelfingre på én gang, og læg spillet på hjemmeskærmen. Startes af koer.sh.
#import <XCTest/XCTest.h>

// Xcodes egen måde at lave flere fingre på. Den er ikke offentlig, men det er den, der ligger under tap og swipe
@interface XCPointerEventPath : NSObject
- (instancetype)initForTouchAtPoint:(CGPoint)p offset:(double)t;
- (void)moveToPoint:(CGPoint)p atOffset:(double)t;
- (void)liftUpAtOffset:(double)t;
@end
@interface XCSynthesizedEventRecord : NSObject
- (instancetype)initWithName:(NSString *)n interfaceOrientation:(UIInterfaceOrientation)o;
- (void)addPointerEventPath:(XCPointerEventPath *)p;
- (BOOL)synthesizeWithError:(NSError **)e;
@end

@interface Proeve : XCTestCase
@end
@implementation Proeve {
  XCUIApplication *app;
  CGFloat bredde; // telefonens bredde, når den står op
}
- (void)setUp {
  self.continueAfterFailure = NO;
  XCUIDevice.sharedDevice.orientation = UIDeviceOrientationPortrait;
}
static void billede(NSString *navn) {
  NSString *mappe = NSProcessInfo.processInfo.environment[@"UD"] ?: NSTemporaryDirectory();
  [XCUIScreen.mainScreen.screenshot.PNGRepresentation writeToFile:[mappe stringByAppendingFormat:@"/%@.png", navn] atomically:YES];
}
static void billedeOm(double t, NSString *navn) {
  dispatch_after(dispatch_time(DISPATCH_TIME_NOW, (int64_t)(t * NSEC_PER_SEC)), dispatch_get_global_queue(QOS_CLASS_USER_INITIATED, 0), ^{
    billede(navn);
  });
}

// ---------------- fingre
/// Punkterne sendes, som om telefonen står op, også når den ligger ned
- (CGPoint)staa:(CGPoint)p {
  return XCUIDevice.sharedDevice.orientation == UIDeviceOrientationLandscapeLeft ? CGPointMake(bredde - p.y, p.x) : p;
}
- (XCPointerEventPath *)finger:(CGPoint)p {
  return [[NSClassFromString(@"XCPointerEventPath") alloc] initForTouchAtPoint:[self staa:p] offset:0];
}
- (void)foer:(XCPointerEventPath *)f fra:(CGPoint)a til:(CGPoint)b ved:(double)t tid:(double)d {
  for (int i = 1; i <= 12; i++) {
    double u = i / 12.0, k = u * u * (3 - 2 * u);
    [f moveToPoint:[self staa:CGPointMake(a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k)] atOffset:t + d * u];
  }
}
/// Fingrene i ét kald skal alle begynde på samme tid, ellers får Safari falske tryk
- (void)send:(NSArray<XCPointerEventPath *> *)fingre {
  XCSynthesizedEventRecord *r = [[NSClassFromString(@"XCSynthesizedEventRecord") alloc] initWithName:@"tomler" interfaceOrientation:UIInterfaceOrientationPortrait];
  for (XCPointerEventPath *f in fingre) [r addPointerEventPath:f];
  NSError *e = nil;
  XCTAssertTrue([r synthesizeWithError:&e], @"%@", e);
}
- (void)tryk:(CGPoint)p tid:(double)t {
  XCPointerEventPath *f = [self finger:p];
  [f liftUpAtOffset:t];
  [self send:@[ f ]];
}
/// Midten af den nederste knap med et af navnene. Fanen øverst i menuen hedder det samme som den store knap
- (CGPoint)knap:(NSArray<NSString *> *)navne {
  XCUIElementQuery *Q = [app.webViews.buttons matchingPredicate:[NSPredicate predicateWithFormat:@"label IN %@", navne]];
  XCTAssertTrue([Q.firstMatch waitForExistenceWithTimeout:20], @"mangler %@", navne);
  CGRect r = CGRectZero;
  for (XCUIElement *e in Q.allElementsBoundByIndex)
    if (e.frame.origin.y >= r.origin.y) r = e.frame;
  return CGPointMake(CGRectGetMidX(r), CGRectGetMidY(r));
}

// ---------------- turen
/// Menu, start, vrid og svirp med højre tommel, mens venstre ligger på glasset, og en luffe i luften
- (void)spil {
  XCUIDevice.sharedDevice.orientation = UIDeviceOrientationLandscapeLeft;
  sleep(4);
  bredde = MIN(app.frame.size.width, app.frame.size.height);
  billede(@"1-menu");
  [self tryk:[self knap:@[ @"Ride", @"Resume" ]] tid:0.07];
  sleep(2);
  billede(@"2-koerer");
  CGPoint pop = [self knap:@[ @"Pop" ]], luffe = [self knap:@[ @"Grab with the right hand" ]], igen = [self knap:@[ @"Try again" ]];
  XCTAssertGreaterThan(luffe.y - igen.y, 40, @"luffen og Try again ligger oven i hinanden");
  CGPoint v = CGPointMake(pop.x + 40, pop.y + 118), h = CGPointMake(luffe.x - 40, luffe.y + 112), a = CGPointMake(h.x - 62, h.y + 9), b = CGPointMake(h.x + 62, h.y - 14);
  double T = NSProcessInfo.processInfo.environment[@"KAST"].doubleValue ?: 2.5;
  [self tryk:igen tid:0.06]; // forfra, så tiden til hoppet er den samme hver gang
  XCPointerEventPath *f1 = [self finger:v], *f2 = [self finger:h];
  [self foer:f1 fra:v til:CGPointMake(v.x + 4, v.y - 3) ved:0.1 tid:0.2];
  [f1 liftUpAtOffset:T + 0.3];
  [self foer:f2 fra:h til:a ved:T - 0.88 tid:0.2];
  [self foer:f2 fra:a til:b ved:T tid:0.11];
  [f2 liftUpAtOffset:T + 0.115];
  billedeOm(T - 0.35, @"3-vrid");
  [self send:@[ f1, f2 ]];
  billedeOm(0.35, @"4-greb");
  [self tryk:luffe tid:0.7];
  sleep(1);
  billede(@"5-landet");
  sleep(2);
}
- (void)testSafari {
  app = [[XCUIApplication alloc] initWithBundleIdentifier:@"com.apple.mobilesafari"];
  [app activate];
  sleep(8);
  billede(@"0-staaende");
  [self spil];
}
- (void)testHjemmeskaerm {
  app = [[XCUIApplication alloc] initWithBundleIdentifier:@"com.apple.mobilesafari"];
  [app activate];
  sleep(10);
  for (NSString *n in @[ @"MoreMenuButton", @"ShareButton" ]) {
    XCUIElement *e = [app.buttons matchingIdentifier:n].firstMatch;
    XCTAssertTrue([e waitForExistenceWithTimeout:60], @"mangler %@", n); // en ny simulator er sløv de første minutter
    [e tap];
    sleep(4);
  }
  XCUIElement *foej = [app descendantsMatchingType:XCUIElementTypeAny][@"Add to Home Screen"].firstMatch;
  for (int i = 0; i < 8 && !(foej.exists && foej.isHittable); i++) {
    [app swipeUp];
    sleep(2);
  }
  [foej tap];
  sleep(3);
  billede(@"0-foej");
  [app.buttons[@"Add"].firstMatch tap];
  sleep(3);
  [self testFraIkonet];
}
- (void)testFraIkonet {
  XCUIApplication *hjem = [[XCUIApplication alloc] initWithBundleIdentifier:@"com.apple.springboard"];
  [XCUIDevice.sharedDevice pressButton:XCUIDeviceButtonHome];
  sleep(3);
  XCUIElement *ikon = hjem.icons[@"Crab Park"].firstMatch;
  XCTAssertTrue([ikon waitForExistenceWithTimeout:30], @"spillet ligger ikke på hjemmeskærmen");
  for (int i = 0; i < 4 && !ikon.isHittable; i++) { // det kan ligge på næste side
    [hjem swipeLeft];
    sleep(2);
  }
  billede(@"0-hjemmeskaerm");
  [ikon tap];
  sleep(12);
  app = [[XCUIApplication alloc] initWithBundleIdentifier:@"com.apple.webapp"];
  [self spil];
}
@end
