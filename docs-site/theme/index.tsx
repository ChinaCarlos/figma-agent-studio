import { Layout as OriginalLayout } from "@rspress/core/theme-original";
import { StudioHome } from "./StudioHome";
import { SitePreferences } from "./SitePreferences";
export * from "@rspress/core/theme-original";
export function Layout() {
  return (
    <OriginalLayout
      HomeLayout={StudioHome}
      afterNavMenu={<SitePreferences />}
    />
  );
}
