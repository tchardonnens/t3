import { useQueryClient } from "@tanstack/react-query";
import { isResizable, photo, siteQuery } from "./sites";

const warmed = new Set<string>();

// Starts loading a site's details and large photo on hover, so they are often ready by the click.
export function usePrefetchSite() {
  const client = useQueryClient();
  return (site: { id: number; image: string }) => {
    client.prefetchQuery(siteQuery(site.id));
    if (site.image && isResizable(site.image) && !warmed.has(site.image)) {
      warmed.add(site.image);
      new Image().src = photo(site.image, 800);
    }
  };
}
