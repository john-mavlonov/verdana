export const BRAND_FONT_OPTIONS = [
  { value: 'inherit', label: 'По умолчанию', stack: 'inherit' },
  { value: 'Arial', label: 'Arial', stack: 'Arial, sans-serif' },
  { value: 'Helvetica', label: 'Helvetica', stack: 'Helvetica, Arial, sans-serif' },
  { value: 'Georgia', label: 'Georgia', stack: 'Georgia, serif' },
  { value: 'Times New Roman', label: 'Times New Roman', stack: '"Times New Roman", serif' },
  { value: 'Courier New', label: 'Courier New', stack: '"Courier New", monospace' },
  { value: 'Verdana', label: 'Verdana', stack: 'Verdana, sans-serif' },
  { value: 'Tahoma', label: 'Tahoma', stack: 'Tahoma, sans-serif' },
  { value: 'Trebuchet MS', label: 'Trebuchet MS', stack: '"Trebuchet MS", sans-serif' },
  { value: 'system-ui', label: 'System UI', stack: 'system-ui, sans-serif' },
  { value: 'Inter', label: 'Inter', stack: 'Inter, sans-serif' },
  { value: 'Roboto', label: 'Roboto', stack: 'Roboto, sans-serif' },
  { value: 'Open Sans', label: 'Open Sans', stack: '"Open Sans", sans-serif' },
  { value: 'Lato', label: 'Lato', stack: 'Lato, sans-serif' },
  { value: 'Montserrat', label: 'Montserrat', stack: 'Montserrat, sans-serif' },
  { value: 'Manrope', label: 'Manrope', stack: 'Manrope, sans-serif' },
  { value: 'Outfit', label: 'Outfit', stack: 'Outfit, sans-serif' },
  { value: 'IBM Plex Mono', label: 'IBM Plex Mono', stack: '"IBM Plex Mono", monospace' },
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

export function parseBrandName(name: string): BrandNameSegment[] {
  const segments: BrandNameSegment[] = [];
  const colorPattern = /\{([^{}]+)\}/g;
  let cursor = 0;
  let activeColor: string | undefined;

  for (const match of name.matchAll(colorPattern)) {
    const color = match[1];
    if (!color || !isCssColor(color)) continue;
    const start = match.index ?? cursor;
    if (start > cursor) segments.push({ text: name.slice(cursor, start), color: activeColor });
    activeColor = color;
    cursor = start + match[0].length;
  }

  if (cursor < name.length || segments.length === 0) {
    segments.push({ text: name.slice(cursor), color: activeColor });
  }
  return segments;
}

export function stripBrandNameMarkup(name: string): string {
  return parseBrandName(name)
    .map((segment) => segment.text)
    .join('');
}

export function getBrandFontStack(fontFamily: string | undefined): string | undefined {
  return BRAND_FONT_OPTIONS.find((font) => font.value === fontFamily)?.stack;
}
