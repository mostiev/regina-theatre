"""Build the scroll renderer's motion map from an existing camera film (OpenCV + NumPy)."""
import argparse
import gzip
from pathlib import Path

import cv2
import numpy as np


def displacements(frame, other, flow, reverse, coords, grid, scale):
    projected = coords + flow
    warped = cv2.remap(other, projected, None, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
    reversed_flow = cv2.remap(reverse, projected, None, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
    mismatch = np.linalg.norm(flow + reversed_flow, axis=2)
    difference = cv2.absdiff(frame, warped).astype(np.float32)
    # Newly revealed edges can have no correspondence in the preceding frame.
    unreliable = np.clip((mismatch - 1.5) / 3, 0, 1) * np.clip((difference - 12) / 40, 0, 1)
    field = cv2.resize(flow * (1 - unreliable[:, :, None]), grid, interpolation=cv2.INTER_AREA)
    return np.clip(np.rint(field * scale * 2) + 128, 0, 255).astype(np.uint8)


def build(movie, destination):
    capture = cv2.VideoCapture(str(movie))
    width = int(capture.get(cv2.CAP_PROP_FRAME_WIDTH))
    height = int(capture.get(cv2.CAP_PROP_FRAME_HEIGHT))
    if (width, height) == (852, 1846):
        frames, columns, grid, work = 213, 15, (32, 68), (300, 650)
    elif (width, height) == (1920, 1080):
        frames, columns, grid, work = 142, 12, (64, 36), (640, 360)
    else:
        raise ValueError(f"Unsupported camera film dimensions {width}×{height}")
    atlas = np.full((((frames + columns - 1) // columns) * grid[1], columns * grid[0], 4), 128, np.uint8)
    coords = np.stack(np.meshgrid(np.arange(work[0], dtype=np.float32),
                                  np.arange(work[1], dtype=np.float32)), axis=2)
    scale = np.array([width / work[0], height / work[1]], dtype=np.float32)
    estimator = cv2.DISOpticalFlow_create(cv2.DISOPTICAL_FLOW_PRESET_MEDIUM)

    def store(frame_index, channel, values):
        x = frame_index % columns * grid[0]
        y = frame_index // columns * grid[1]
        atlas[y:y + grid[1], x:x + grid[0], channel:channel + 2] = values

    previous = None
    count = 0
    try:
        while True:
            ok, picture = capture.read()
            if not ok:
                break
            current = cv2.cvtColor(cv2.resize(picture, work, interpolation=cv2.INTER_AREA), cv2.COLOR_BGR2GRAY)
            if previous is not None:
                forward = estimator.calc(previous, current, None)
                backward = estimator.calc(current, previous, None)
                store(count - 1, 0, displacements(previous, current, forward, backward, coords, grid, scale))
                store(count, 2, displacements(current, previous, backward, forward, coords, grid, scale))
            count += 1
            previous = current
    finally:
        capture.release()
    if count != frames:
        raise ValueError(f"Expected {frames} camera poses, decoded {count}")
    # Planar row deltas compress well and reconstruct exactly in the browser.
    packed = atlas.copy()
    packed[:, 1:] = atlas[:, 1:] - atlas[:, :-1]
    destination.parent.mkdir(parents=True, exist_ok=True)
    destination.write_bytes(gzip.compress(packed.transpose(2, 0, 1).tobytes(), compresslevel=6, mtime=0))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("movie", type=Path)
    parser.add_argument("destination", type=Path)
    args = parser.parse_args()
    cv2.setNumThreads(2)
    build(args.movie, args.destination)
