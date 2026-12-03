// A receipt without this marker belongs to a device that connected before typed chips became a setting.
const FIRST_CONNECTION = "ovis:fork-image-chips-first-connection";

export function markNewImageChipsDevice(storage: Pick<Storage, "setItem">): void {
  storage.setItem(FIRST_CONNECTION, "1");
}

export function predatesImageChipsSetting(storage: Pick<Storage, "getItem">): boolean {
  return storage.getItem(FIRST_CONNECTION) === null;
}
