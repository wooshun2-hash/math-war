// When a dropped page may come back to its room, and when it has to stop (KO / EN pages, server)

export const CLOSE_REPLACED = 4000; // the same student opened the room somewhere else
export const CLOSE_EXPIRED = 4002; // the room reached its 48 hours while the page was open
export const CLOSE_NO_ROOM = 4004; // there is no such room any more

export const isRoomGone = (code) => code === CLOSE_EXPIRED || code === CLOSE_NO_ROOM;

// Quick at first, because a class is usually waiting on a short Wi-Fi drop.
export const reconnectDelay = (tries) => (tries < 5 ? 1500 : 5000);
