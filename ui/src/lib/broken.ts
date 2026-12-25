// Songs YouTube refused every way the app knows to ask, so Playlist Tune-Up can point at them.
// One that plays after all is forgotten here.
const KEY = 'fof:broken:v1';
let ids: string[] | null = null;
function read(): string[] {
	if (ids) return ids;
	try {
		ids = JSON.parse(localStorage.getItem(KEY) ?? '[]');
	} catch {
		/* unreadable: start over */
	}
	return (ids = Array.isArray(ids) ? ids : []);
}
function write(next: string[]) {
	ids = next.slice(-500);
	try {
		localStorage.setItem(KEY, JSON.stringify(ids));
	} catch {
		/* storage full */
	}
}
export const isBroken = (id: string) => read().includes(id);
export const noteBroken = (id: string) => void (isBroken(id) || write([...read(), id]));
export const notePlayed = (id: string) => void (isBroken(id) && write(read().filter((x) => x !== id)));
