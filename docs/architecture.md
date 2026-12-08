# Architecture

## Module layout

```
lib/
  index.ts      # Public exports
  toJSON.ts     # csvToJson → exported as toJSON
  fromJSON.ts   # jsonArrayToCsv → exported as fromJSON
dist/           # tsc output (CommonJS + .d.ts)
```

`lib/index.ts` re-exports:

- `toJSON` from `./toJSON` (`csvToJson`)
- `fromJSON` from `./fromJSON` (`jsonArrayToCsv`)

The build targets ES2015. The TypeScript `node16` module setting emits CommonJS for this package, and JavaScript and declaration files go to `dist/`.

## CSV → JSON (`toJSON`)

1. Strip an initial UTF-8 BOM and reject empty input.
2. Tokenize records in a single pass using literal delimiters. The parser handles quoted fields and escaped quotes (`""`). Lenient mode skips blank records with LF, CRLF, and CR separators. Strict mode enforces CRLF record separators, field counts, closing quotes, and RFC 4180 character rules.
3. Require at least one header record and one data record.
4. Trim tokens by default before compiling header paths; this maintains ergonomic JSON property names. `preserveHeaderSpaces` and `preserveValueSpaces` independently retain the original surrounding whitespace when required. Strict mode preserves whitespace. Compile header paths once into segment arrays (reject dangerous keys and excessive depth up front).
5. For each data row, assign values along the precompiled paths iteratively. Reject the row if it assigns scalar and nested values to the same path.
6. Coerce cell values:
   - quoted cells and preserved whitespace-only cells → `string`
   - unquoted numeric strings → `number`
   - unquoted `true` / `false` → `boolean`
   - otherwise → string
Empty cells do not set a property on the object for that header.

## JSON → CSV (`fromJSON`)

1. Require a non-empty array of row objects. Report null, primitive, or array rows with their zero-based index.
2. Walk each object depth-first using own keys only (`Object.keys`). Leaf values contribute a dotted header path (`name.first`) and a per-row value map.
3. Skip dangerous keys (`__proto__`, `prototype`, `constructor`); reject circular references and nesting deeper than 100 levels.
4. Collect the union of headers across all objects (order follows first appearance).
5. Emit a header line with each header quoted (internal `"` doubled), joined by the delimiter. Records are separated with RFC 4180 `CRLF` (`\r\n`) line endings.
6. Emit data rows: missing keys become empty fields; strings are quoted and internal `"` doubled; strings starting with `=`, `+`, `-`, or `@` are prefixed with `'` to reduce spreadsheet formula injection; numbers/booleans are written without extra quotes. `null` becomes an empty cell.

Nested plain objects are flattened. Arrays are walked as objects (index keys become path segments). Prefer plain JSON objects and scalars for predictable output.

## Design notes

- The library is intentionally small: no runtime dependencies, synchronous string APIs.
- Default-comma input and output follow RFC 4180 record separators, quoting, escaped quotes, commas, and multiline quoted fields. Trimming is the default JSON-mapping policy, although RFC 4180 treats spaces as field data; callers can opt into their preservation. The optional custom delimiter and automatic value coercion are library extensions.
- The parser requires a header row to map columns to object properties, while RFC 4180 also permits headerless files.
- Tests under `test/` encode expected behavior for nesting, delimiters, coercion, and missing fields; treat them as the behavior contract when docs and code disagree.
