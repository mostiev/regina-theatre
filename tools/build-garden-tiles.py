"""Pack the existing garden motion masks into independently addressable RGBA frames."""
import argparse
import gzip
from pathlib import Path
import struct

import numpy as np
from PIL import Image


def pack(atlas, destination):
    width, height, frames, columns = 384, 216, 142, 8
    image = np.asarray(Image.open(atlas).convert("RGBA"))
    rows = (frames + columns - 1) // columns
    if image.shape[:2] != (rows * height, columns * width):
        raise ValueError("Unexpected garden atlas dimensions")

    body = bytearray()
    offsets = [0]
    for index in range(frames):
        row, col = divmod(index, columns)
        tile = image[row*height:(row+1)*height, col*width:(col+1)*width].reshape(-1, 4).copy()
        tile[tile[:, 3] == 0] = 0
        visible = np.flatnonzero(tile[:, 3])
        if visible.size:
            # Short transparent gaps compress well inside a span.
            gaps = np.flatnonzero(np.diff(visible) > 5)
            starts = np.r_[visible[0], visible[gaps+1]]
            stops = np.r_[visible[gaps]+1, visible[-1]+1]
            for start, stop in zip(starts, stops):
                body.extend(struct.pack("<II", start, stop-start))
                body.extend(tile[start:stop].tobytes())
        offsets.append(len(body))

    header = struct.pack("<4sHHI", b"RTM1", width, height, frames)
    index = struct.pack(f"<{len(offsets)}I", *offsets)
    destination.parent.mkdir(parents=True, exist_ok=True)
    destination.write_bytes(gzip.compress(header + index + body, compresslevel=6, mtime=0))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("atlas", type=Path)
    parser.add_argument("destination", type=Path)
    args = parser.parse_args()
    pack(args.atlas, args.destination)
