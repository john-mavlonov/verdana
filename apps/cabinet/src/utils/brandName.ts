const SYSTEM_FONT_OPTIONS = [
  { value: 'inherit', label: 'По умолчанию', stack: 'inherit' },
] as const;

const LEGACY_SYSTEM_FONT_OPTIONS = [
  { value: 'Arial', label: 'Arial', stack: 'Arial, sans-serif' },
  { value: 'Helvetica', label: 'Helvetica', stack: 'Helvetica, Arial, sans-serif' },
  { value: 'Georgia', label: 'Georgia', stack: 'Georgia, serif' },
  { value: 'Times New Roman', label: 'Times New Roman', stack: '"Times New Roman", serif' },
  { value: 'Courier New', label: 'Courier New', stack: '"Courier New", monospace' },
  { value: 'Verdana', label: 'Verdana', stack: 'Verdana, sans-serif' },
  { value: 'Tahoma', label: 'Tahoma', stack: 'Tahoma, sans-serif' },
  { value: 'Trebuchet MS', label: 'Trebuchet MS', stack: '"Trebuchet MS", sans-serif' },
  { value: 'system-ui', label: 'System UI', stack: 'system-ui, sans-serif' },
] as const;

export const GOOGLE_BRAND_FONT_FAMILIES = [
  'Abril Fatface',
  'Alfa Slab One',
  'Anton',
  'Archivo Black',
  'Bebas Neue',
  'Big Shoulders Display',
  'Black Ops One',
  'Bodoni Moda',
  'Bowlby One SC',
  'Bree Serif',
  'Bungee',
  'Bungee Hairline',
  'Bungee Inline',
  'Bungee Outline',
  'Bungee Shade',
  'Bungee Spice',
  'Bungee Tint',
  'Chango',
  'Chakra Petch',
  'Chonburi',
  'Cinzel',
  'Cinzel Decorative',
  'Cormorant Garamond',
  'Cormorant SC',
  'Cormorant Unicase',
  'Courgette',
  'Dancing Script',
  'Dela Gothic One',
  'DM Serif Display',
  'DynaPuff',
  'Ewert',
  'Fascinate',
  'Fascinate Inline',
  'Faster One',
  'Fjalla One',
  'Fraunces',
  'Fredoka',
  'Fugaz One',
  'Gloock',
  'Graduate',
  'Grandstander',
  'Grenze Gotisch',
  'Great Vibes',
  'Holtwood One SC',
  'Inknut Antiqua',
  'Italiana',
  'Kaushan Script',
  'Knewave',
  'League Gothic',
  'Lilita One',
  'Limelight',
  'Lobster',
  'Lobster Two',
  'Londrina Outline',
  'Londrina Shadow',
  'Londrina Sketch',
  'Londrina Solid',
  'Luckiest Guy',
  'Major Mono Display',
  'Marcellus',
  'Michroma',
  'Monoton',
  'Montserrat Alternates',
  'MuseoModerno',
  'Neonderthaw',
  'New Rocker',
  'Nosifer',
  'Oi',
  'Oleo Script',
  'Orbitron',
  'Oswald',
  'Passion One',
  'Permanent Marker',
  'Pirata One',
  'Playfair Display',
  'Poiret One',
  'Poller One',
  'Press Start 2P',
  'Prata',
  'Rakkas',
  'Racing Sans One',
  'Rajdhani',
  'Righteous',
  'Rye',
  'Russo One',
  'Saira Stencil One',
  'Shrikhand',
  'Six Caps',
  'Slackey',
  'Special Elite',
  'Staatliches',
  'Stardos Stencil',
  'Teko',
  'Titan One',
  'Trade Winds',
  'Truculenta',
  'UnifrakturCook',
  'UnifrakturMaguntia',
  'Yellowtail',
  'Yeseva One',
] as const;

const LEGACY_GOOGLE_BRAND_FONT_FAMILIES = [
  'Inter',
  'Roboto',
  'Open Sans',
  'Lato',
  'Montserrat',
  'Poppins',
  'Oswald',
  'Source Sans 3',
  'Noto Sans',
  'Raleway',
  'Ubuntu',
  'Nunito Sans',
  'Merriweather',
  'Playfair Display',
  'Lora',
  'PT Sans',
  'PT Serif',
  'Rubik',
  'Work Sans',
  'DM Sans',
  'Fira Sans',
  'Fira Code',
  'IBM Plex Sans',
  'IBM Plex Serif',
  'IBM Plex Mono',
  'Manrope',
  'Outfit',
  'Space Grotesk',
  'Space Mono',
  'JetBrains Mono',
  'Source Code Pro',
  'Plus Jakarta Sans',
  'Libre Franklin',
  'Libre Baskerville',
  'Source Serif 4',
  'Crimson Pro',
  'EB Garamond',
  'Cormorant Garamond',
  'Bitter',
  'Spectral',
  'Cardo',
  'Arvo',
  'Cabin',
  'Karla',
  'Mulish',
  'Quicksand',
  'Comfortaa',
  'Josefin Sans',
  'Barlow',
  'Barlow Condensed',
  'Archivo',
  'Asap',
  'Assistant',
  'Hind',
  'Heebo',
  'Oxygen',
  'PT Mono',
  'Inconsolata',
  'Red Hat Display',
  'Red Hat Text',
  'Dosis',
  'Titillium Web',
  'Exo 2',
  'Rajdhani',
  'Sora',
  'Urbanist',
  'Albert Sans',
  'Figtree',
  'Onest',
  'Instrument Sans',
  'Geist',
  'Anton',
  'Bebas Neue',
  'Bree Serif',
  'Cairo',
  'Catamaran',
  'Chakra Petch',
  'Cinzel',
  'Dancing Script',
  'DM Mono',
  'DM Serif Display',
  'Domine',
  'Encode Sans',
  'Epilogue',
  'Frank Ruhl Libre',
  'Gabarito',
  'Golos Text',
  'IBM Plex Sans Condensed',
  'Inria Sans',
  'Inter Tight',
  'Kanit',
  'Kumbh Sans',
  'League Spartan',
  'Lexend',
  'M PLUS 1',
  'M PLUS Rounded 1c',
  'Merriweather Sans',
  'Newsreader',
  'Nunito',
  'Overpass',
] as const;

const LEGACY_SERIF_GOOGLE_FONTS = new Set([
  'Merriweather',
  'Playfair Display',
  'Lora',
  'PT Serif',
  'IBM Plex Serif',
  'Libre Baskerville',
  'Source Serif 4',
  'Crimson Pro',
  'EB Garamond',
  'Cormorant Garamond',
  'Bitter',
  'Spectral',
  'Cardo',
  'Arvo',
  'Bree Serif',
  'Cinzel',
  'DM Serif Display',
  'Domine',
  'Frank Ruhl Libre',
  'Newsreader',
]);

const SERIF_GOOGLE_FONTS = new Set([
  ...LEGACY_SERIF_GOOGLE_FONTS,
  'Abril Fatface',
  'Alfa Slab One',
  'Bodoni Moda',
  'Bowlby One SC',
  'Chonburi',
  'Cinzel Decorative',
  'Cormorant SC',
  'Cormorant Unicase',
  'Ewert',
  'Fascinate',
  'Fascinate Inline',
  'Fraunces',
  'Gloock',
  'Grenze Gotisch',
  'Holtwood One SC',
  'Inknut Antiqua',
  'Italiana',
  'Marcellus',
  'Playfair Display',
  'Prata',
  'Rakkas',
  'Rye',
  'Shrikhand',
  'Yeseva One',
]);

const MONO_GOOGLE_FONTS = new Set([
  'Fira Code',
  'IBM Plex Mono',
  'Space Mono',
  'JetBrains Mono',
  'Source Code Pro',
  'PT Mono',
  'Inconsolata',
  'DM Mono',
  'Major Mono Display',
]);

function createGoogleFontOption(value: string) {
  const familyName = value.includes(' ') ? `"${value}"` : value;
  const category = SERIF_GOOGLE_FONTS.has(value)
    ? 'serif'
    : MONO_GOOGLE_FONTS.has(value)
      ? 'monospace'
      : 'sans-serif';
  return { value, label: value, stack: `${familyName}, ${category}`, googleFont: true as const };
}

const ALL_GOOGLE_BRAND_FONT_FAMILIES = [
  ...new Set([...GOOGLE_BRAND_FONT_FAMILIES, ...LEGACY_GOOGLE_BRAND_FONT_FAMILIES]),
];

export const BRAND_FONT_OPTIONS = [
  ...SYSTEM_FONT_OPTIONS,
  ...GOOGLE_BRAND_FONT_FAMILIES.map(createGoogleFontOption),
] as const;

const BRAND_FONT_RESOLUTION_OPTIONS = [
  ...SYSTEM_FONT_OPTIONS,
  ...LEGACY_SYSTEM_FONT_OPTIONS,
  ...ALL_GOOGLE_BRAND_FONT_FAMILIES.map(createGoogleFontOption),
] as const;

const CSS_COLOR_NAMES = new Set(
  'aliceblue antiquewhite aqua aquamarine azure beige bisque black blanchedalmond blue blueviolet brown burlywood cadetblue chartreuse chocolate coral cornflowerblue cornsilk crimson cyan darkblue darkcyan darkgoldenrod darkgray darkgreen darkgrey darkkhaki darkmagenta darkolivegreen darkorange darkorchid darkred darksalmon darkseagreen darkslateblue darkslategray darkslategrey darkturquoise darkviolet deeppink deepskyblue dimgray dimgrey dodgerblue firebrick floralwhite forestgreen fuchsia gainsboro ghostwhite gold goldenrod gray green greenyellow grey honeydew hotpink indianred indigo ivory khaki lavender lavenderblush lawngreen lemonchiffon lightblue lightcoral lightcyan lightgoldenrodyellow lightgray lightgreen lightgrey lightpink lightsalmon lightseagreen lightskyblue lightslategray lightslategrey lightsteelblue lightyellow lime limegreen linen magenta maroon mediumaquamarine mediumblue mediumorchid mediumpurple mediumseagreen mediumslateblue mediumspringgreen mediumturquoise mediumvioletred midnightblue mintcream mistyrose moccasin navajowhite navy oldlace olive olivedrab orange orangered orchid palegoldenrod palegreen paleturquoise palevioletred papayawhip peachpuff peru pink plum powderblue purple rebeccapurple red rosybrown royalblue saddlebrown salmon sandybrown seagreen seashell sienna silver skyblue slateblue slategray slategrey snow springgreen steelblue tan teal thistle tomato turquoise violet wheat white whitesmoke yellow yellowgreen transparent currentcolor'.split(
    ' ',
  ),
);

function isCssColor(value: string): boolean {
  if (/^#(?:[\da-f]{3}|[\da-f]{4}|[\da-f]{6}|[\da-f]{8})$/i.test(value)) return true;
  if (typeof CSS !== 'undefined' && CSS.supports('color', value)) return true;
  return CSS_COLOR_NAMES.has(value.toLowerCase());
}

export interface BrandNameSegment {
  text: string;
  color?: string;
}

export function parseBrandName(name: string | null | undefined): BrandNameSegment[] {
  const source = typeof name === 'string' ? name : '';
  const segments: BrandNameSegment[] = [];
  const colorPattern = /\{([^{}]+)\}/g;
  let cursor = 0;
  let activeColor: string | undefined;

  for (const match of source.matchAll(colorPattern)) {
    const color = match[1];
    if (!color || !isCssColor(color)) continue;
    const start = match.index ?? cursor;
    if (start > cursor) segments.push({ text: source.slice(cursor, start), color: activeColor });
    activeColor = color;
    cursor = start + match[0].length;
  }

  if (cursor < source.length || segments.length === 0) {
    segments.push({ text: source.slice(cursor), color: activeColor });
  }
  return segments;
}

export function stripBrandNameMarkup(name: string | null | undefined): string {
  return parseBrandName(name)
    .map((segment) => segment.text)
    .join('');
}

export function getBrandFontStack(fontFamily: string | undefined): string | undefined {
  return BRAND_FONT_RESOLUTION_OPTIONS.find((font) => font.value === fontFamily)?.stack;
}

export function loadBrandFont(fontFamily: string | undefined): void {
  if (typeof document === 'undefined' || !fontFamily) return;
  const font = BRAND_FONT_RESOLUTION_OPTIONS.find((option) => option.value === fontFamily);
  if (!font || !('googleFont' in font) || !font.googleFont) return;

  const fontId = `cabinet-brand-font-${fontFamily.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
  if (document.getElementById(fontId)) return;

  const stylesheet = document.createElement('link');
  stylesheet.id = fontId;
  stylesheet.rel = 'stylesheet';
  stylesheet.href = `https://fonts.googleapis.com/css2?family=${encodeURIComponent(fontFamily).replace(/%20/g, '+')}&display=swap`;
  stylesheet.crossOrigin = 'anonymous';
  document.head.append(stylesheet);
}
