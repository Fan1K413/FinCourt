import { useMemo } from "react";
import { createQuarterLensMap, createRoundedLensMap } from "../../lib/liquidGlass";

/**
 * Hidden SVG optical displacement filters powered by Canvas2D SDF normal maps.
 * Applied gently to optical glass lenses with automatic backdrop-filter fallback.
 */
export function LiquidGlassFilters() {
  const pillMap = useMemo(() => createRoundedLensMap(360, 52, 26, 16), []);
  const quarterMap = useMemo(() => createQuarterLensMap(396, 28), []);
  const hubMap = useMemo(() => createQuarterLensMap(154, 18), []);

  if (!pillMap || !quarterMap || !hubMap) return null;

  return (
    <svg
      width="0"
      height="0"
      style={{ position: "fixed", pointerEvents: "none", opacity: 0 }}
      aria-hidden="true"
    >
      <defs>
        <filter id="fc-lens-pill" x="-6%" y="-6%" width="112%" height="112%" colorInterpolationFilters="sRGB">
          <feImage href={pillMap} result="lensMap" preserveAspectRatio="none" />
          <feDisplacementMap
            in="SourceGraphic"
            in2="lensMap"
            scale="14"
            xChannelSelector="R"
            yChannelSelector="G"
            result="displaced"
          />
          <feColorMatrix in="displaced" type="saturate" values="1.24" />
        </filter>

        <filter id="fc-lens-quarter" x="0%" y="0%" width="100%" height="100%" colorInterpolationFilters="sRGB">
          <feImage href={quarterMap} result="qMap" preserveAspectRatio="none" />
          <feDisplacementMap
            in="SourceGraphic"
            in2="qMap"
            scale="20"
            xChannelSelector="R"
            yChannelSelector="G"
            result="qDisplaced"
          />
          <feColorMatrix in="qDisplaced" type="saturate" values="1.26" />
        </filter>

        <filter id="fc-lens-hub" x="0%" y="0%" width="100%" height="100%" colorInterpolationFilters="sRGB">
          <feImage href={hubMap} result="hMap" preserveAspectRatio="none" />
          <feDisplacementMap
            in="SourceGraphic"
            in2="hMap"
            scale="14"
            xChannelSelector="R"
            yChannelSelector="G"
            result="hDisplaced"
          />
          <feColorMatrix in="hDisplaced" type="saturate" values="1.22" />
        </filter>
      </defs>
    </svg>
  );
}
