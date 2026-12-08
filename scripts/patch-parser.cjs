// Local compatibility patch for eafc-db-kit 1.1.0 (MIT).
// Both read and write call the same scanner; do not alter any save bytes.
const fs=require('node:fs');const path=require('node:path');
const root=path.join(__dirname,'..','node_modules','eafc-db-kit');
const pkg=JSON.parse(fs.readFileSync(path.join(root,'package.json'),'utf8'));
if(pkg.version!=='1.1.0')throw Error('Review parser patch for dependency '+pkg.version);
const file=path.join(root,'dist','infrastructure','binary','database-parser.js');
const source=fs.readFileSync(file,'utf8');
const marker='FC_SAVE_EDITOR_NEGATIVE_COUNT_PATCH_V1';
if(source.includes(marker))process.exit(0);
const from=source.indexOf('export function findDatabase('),to=source.indexOf('export function parseDatabase(',from);
if(from<0||to<0||!source.slice(from,to).includes('hasDatabaseSignature(bytes, offset)'))throw Error('Unexpected upstream scanner; review compatibility patch');
const replacement=`// FC_SAVE_EDITOR_NEGATIVE_COUNT_PATCH_V1
// A signature alone is not enough to identify a database after a negative count.
function compatibleHeader(bytes, offset) {
    if (offset + 28 > bytes.length || !hasDatabaseSignature(bytes, offset)) return null;
    const flag = bytes[offset + 4];
    if (flag > 1 || bytes[offset + 5] || bytes[offset + 6] || bytes[offset + 7]) return null;
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const little = flag === 0;
    const length = view.getInt32(offset + 8, little);
    const count = view.getInt32(offset + 16, little);
    if (length < 28 || length > bytes.length - offset) return null;
    if (count < 0) return { negative: true, length };
    if (count < 1 || count > 4096 || 28 + count * 8 > length) return null;
    const base = 28 + count * 8, offsets = [], names = new Set();
    for (let i = 0; i < count; i++) {
        const p = offset + 24 + i * 8;
        const name = String.fromCharCode(...bytes.subarray(p, p + 4));
        if (!/^[ -~]{4}$/.test(name) || names.has(name)) return null;
        names.add(name);
        const relative = base + view.getUint32(p + 4, little);
        if (relative + 36 > length) return null;
        offsets.push(relative);
    }
    offsets.sort((a,b) => a-b);
    if (offsets.some((x,i) => x + 36 > (offsets[i+1] ?? length))) return null;
    return { negative: false, length };
}
export function findDatabase(bytes, start) {
    let negative = -1, negativeEnd = -1;
    for (let offset = start; offset <= bytes.length - 4; offset++) {
        if (bytes[offset] !== 0x44 || !hasDatabaseSignature(bytes, offset)) continue;
        const header = compatibleHeader(bytes, offset);
        if (negative < 0) {
            if (!header?.negative) return offset; // preserve normal upstream behavior
            negative = offset;
            negativeEnd = offset + header.length;
            continue;
        }
        // Require a non-overlapping, structurally sound subsequent block.
        // Otherwise retain the original exception, not an invented table count.
        if (offset >= negativeEnd && header && !header.negative) return offset;
    }
    return negative;
}

`;
fs.writeFileSync(file,source.slice(0,from)+replacement+source.slice(to));
console.log('FC Save Editor: installed bounded database signature compatibility patch');
