import { useState } from "react";
import { isResizable, photo } from "../lib/sites";

// Shows the small photo (already cached from the list) blurred, and fades the large one in once loaded.
export default function Photo({ src, alt, credit }: { src: string, alt: string, credit?: string }) {
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  if (!src || failed) return null;
  return (
    <figure className="mt-3">
      <div className="relative aspect-[16/10] w-full overflow-hidden rounded-lg bg-black/[0.05]">
        {isResizable(src) && (
          <img src={photo(src, 160)} alt="" aria-hidden className="absolute inset-0 h-full w-full scale-110 object-cover blur-lg" />
        )}
        <img src={photo(src, 800)} alt={alt} onLoad={() => setLoaded(true)} onError={() => setFailed(true)}
          className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-500 ${loaded ? 'opacity-100' : 'opacity-0'}`} />
      </div>
      {credit && <figcaption className="mt-1 text-[11px] text-black/45">{credit}</figcaption>}
    </figure>
  );
}
