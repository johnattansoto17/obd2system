import React from 'react';
import Svg, { Circle, Line, Path, Rect } from 'react-native-svg';

export type AppIconName =
  | 'gauge'
  | 'activity'
  | 'sensors'
  | 'alert'
  | 'diagnostics'
  | 'history'
  | 'settings'
  | 'trash'
  | 'wifi'
  | 'bluetooth'
  | 'play'
  | 'pause'
  | 'refresh'
  | 'arrowLeft'
  | 'arrowRight'
  | 'check'
  | 'share'
  | 'brand'
  | 'truck'
  | 'fuel'
  | 'droplet'
  | 'download'
  | 'copy';

interface AppIconProps {
  name: AppIconName;
  size?: number;
  color?: string;
  strokeWidth?: number;
}

/**
 * Iconografía vectorial minimalista (línea fina uniforme) compatible con iOS, Android y Web.
 * Sustituye emojis y símbolos Unicode para una apariencia profesional y consistente.
 */
export function AppIcon({
  name,
  size = 18,
  color = '#CBD5E1',
  strokeWidth = 1.65,
}: AppIconProps) {
  const strokeProps = {
    stroke: color,
    strokeWidth,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    fill: 'none',
  };

  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      {name === 'gauge' && (
        <>
          <Path d="M4.6 17a9 9 0 1 1 14.8 0" {...strokeProps} />
          <Path d="M12 13l4.2-4.2" {...strokeProps} />
          <Circle cx="12" cy="13" r="1.4" fill={color} stroke="none" />
          <Line x1="7" y1="17" x2="8.5" y2="17" {...strokeProps} />
          <Line x1="15.5" y1="17" x2="17" y2="17" {...strokeProps} />
        </>
      )}

      {name === 'activity' && (
        <Path d="M3 12h3.5l2.3-6 4.4 12 2.6-6H21" {...strokeProps} />
      )}

      {name === 'sensors' && (
        <>
          <Rect x="4" y="4" width="6.5" height="6.5" rx="1.5" {...strokeProps} />
          <Rect x="13.5" y="4" width="6.5" height="6.5" rx="1.5" {...strokeProps} />
          <Rect x="4" y="13.5" width="6.5" height="6.5" rx="1.5" {...strokeProps} />
          <Rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.5" {...strokeProps} />
        </>
      )}

      {name === 'alert' && (
        <>
          <Path d="M12 3.8L2.8 19.6a1.2 1.2 0 0 0 1.04 1.8h16.32a1.2 1.2 0 0 0 1.04-1.8L12 3.8z" {...strokeProps} />
          <Line x1="12" y1="9.8" x2="12" y2="14.2" {...strokeProps} />
          <Circle cx="12" cy="17.4" r="0.9" fill={color} stroke="none" />
        </>
      )}

      {name === 'diagnostics' && (
        <>
          <Path d="M4 8V6a2 2 0 0 1 2-2h2" {...strokeProps} />
          <Path d="M16 4h2a2 2 0 0 1 2 2v2" {...strokeProps} />
          <Path d="M20 16v2a2 2 0 0 1-2 2h-2" {...strokeProps} />
          <Path d="M8 20H6a2 2 0 0 1-2-2v-2" {...strokeProps} />
          <Path d="M7.5 12h2.2l1.6-3.2 2.2 6.4 1.6-3.2h1.4" {...strokeProps} />
        </>
      )}

      {name === 'history' && (
        <>
          <Path d="M3.5 12a8.5 8.5 0 1 0 2.6-6.1L3.5 8.5" {...strokeProps} />
          <Path d="M3.5 4.2v4.3h4.3" {...strokeProps} />
          <Path d="M12 7.5v4.8l3.2 2" {...strokeProps} />
        </>
      )}

      {name === 'settings' && (
        <>
          <Circle cx="12" cy="12" r="3" {...strokeProps} />
          <Path
            d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 1 1 0 4h-.09c-.66 0-1.25.4-1.51 1z"
            {...strokeProps}
          />
        </>
      )}

      {name === 'trash' && (
        <>
          <Line x1="4" y1="6.5" x2="20" y2="6.5" {...strokeProps} />
          <Path d="M9.2 6.5V4.8A1.3 1.3 0 0 1 10.5 3.5h3a1.3 1.3 0 0 1 1.3 1.3v1.7" {...strokeProps} />
          <Path d="M6.4 6.5l.9 12.2a1.8 1.8 0 0 0 1.8 1.7h5.8a1.8 1.8 0 0 0 1.8-1.7l.9-12.2" {...strokeProps} />
          <Line x1="10" y1="10.8" x2="10" y2="16.2" {...strokeProps} />
          <Line x1="14" y1="10.8" x2="14" y2="16.2" {...strokeProps} />
        </>
      )}

      {name === 'wifi' && (
        <>
          <Path d="M2.5 8.8a15.5 15.5 0 0 1 19 0" {...strokeProps} />
          <Path d="M5.8 12.4a10.5 10.5 0 0 1 12.4 0" {...strokeProps} />
          <Path d="M9.2 15.9a5.5 5.5 0 0 1 5.6 0" {...strokeProps} />
          <Circle cx="12" cy="19.2" r="1.1" fill={color} stroke="none" />
        </>
      )}

      {name === 'bluetooth' && (
        <Path d="M7 7.5l10 9-5 4.5V3l5 4.5-10 9" {...strokeProps} />
      )}

      {name === 'play' && (
        <Path d="M7.5 5.2l11 6.8-11 6.8V5.2z" {...strokeProps} />
      )}

      {name === 'pause' && (
        <>
          <Line x1="8.5" y1="5.5" x2="8.5" y2="18.5" {...strokeProps} />
          <Line x1="15.5" y1="5.5" x2="15.5" y2="18.5" {...strokeProps} />
        </>
      )}

      {name === 'refresh' && (
        <>
          <Path d="M20 11a8 8 0 1 0 1.4 5.5" {...strokeProps} />
          <Path d="M20 4.5v6.5h-6.5" {...strokeProps} />
        </>
      )}

      {name === 'arrowLeft' && (
        <>
          <Line x1="19" y1="12" x2="5.5" y2="12" {...strokeProps} />
          <Path d="M11 6.5L5.5 12l5.5 5.5" {...strokeProps} />
        </>
      )}

      {name === 'arrowRight' && (
        <>
          <Line x1="5" y1="12" x2="18.5" y2="12" {...strokeProps} />
          <Path d="M13 6.5l5.5 5.5-5.5 5.5" {...strokeProps} />
        </>
      )}

      {name === 'check' && <Path d="M4.8 12.6l4.6 4.6L19.2 7" {...strokeProps} />}

      {name === 'share' && (
        <>
          <Path d="M4 13v6a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-6" {...strokeProps} />
          <Path d="M12 3.5V15" {...strokeProps} />
          <Path d="M7.5 8L12 3.5 16.5 8" {...strokeProps} />
        </>
      )}

      {name === 'brand' && (
        <>
          <Path d="M4 15.5a8.5 8.5 0 0 1 16 0" {...strokeProps} />
          <Line x1="12" y1="14" x2="16.2" y2="9.4" {...strokeProps} />
          <Circle cx="12" cy="14" r="1.4" fill={color} stroke="none" />
          <Line x1="6.5" y1="18.5" x2="17.5" y2="18.5" {...strokeProps} />
        </>
      )}

      {name === 'truck' && (
        <>
          <Path d="M3 16V8.5a1.5 1.5 0 0 1 1.5-1.5H14v9H3z" {...strokeProps} />
          <Path d="M14 10h4l3 3.5V16h-7v-6z" {...strokeProps} />
          <Circle cx="7.2" cy="17.2" r="2" {...strokeProps} />
          <Circle cx="17.2" cy="17.2" r="2" {...strokeProps} />
        </>
      )}

      {name === 'fuel' && (
        <>
          <Path d="M5 20V5a1.5 1.5 0 0 1 1.5-1.5h6A1.5 1.5 0 0 1 14 5v15" {...strokeProps} />
          <Line x1="3.5" y1="20" x2="15.5" y2="20" {...strokeProps} />
          <Line x1="7.5" y1="8.5" x2="11.5" y2="8.5" {...strokeProps} />
          <Path d="M14 8.5h2a1.5 1.5 0 0 1 1.5 1.5v5.5a1.5 1.5 0 0 0 3 0V9.5l-2.5-3" {...strokeProps} />
        </>
      )}

      {name === 'droplet' && (
        <Path d="M12 3.5S6 10 6 14.2a6 6 0 0 0 12 0C18 10 12 3.5 12 3.5z" {...strokeProps} />
      )}

      {name === 'download' && (
        <>
          <Path d="M4 15.5v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3" {...strokeProps} />
          <Line x1="12" y1="3.5" x2="12" y2="14.5" {...strokeProps} />
          <Path d="M7.5 10.5L12 15l4.5-4.5" {...strokeProps} />
        </>
      )}

      {name === 'copy' && (
        <>
          <Rect x="8.5" y="8.5" width="11" height="11" rx="2" {...strokeProps} />
          <Path d="M5.5 15.5H5a1.5 1.5 0 0 1-1.5-1.5V5A1.5 1.5 0 0 1 5 3.5h9a1.5 1.5 0 0 1 1.5 1.5v.5" {...strokeProps} />
        </>
      )}
    </Svg>
  );
}
