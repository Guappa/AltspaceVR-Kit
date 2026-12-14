export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface Quat extends Vec3 {
  w: number;
}

export const vec = (east: number, height: number, north: number): Vec3 => ({ x: east, y: height, z: north });
export const add = (left: Vec3, right: Vec3): Vec3 => ({ x: left.x + right.x, y: left.y + right.y, z: left.z + right.z });
export const subtract = (left: Vec3, right: Vec3): Vec3 => ({ x: left.x - right.x, y: left.y - right.y, z: left.z - right.z });
export const scale = (vector: Vec3, factor: number): Vec3 => ({
  x: vector.x * factor,
  y: vector.y * factor,
  z: vector.z * factor,
});
export const dot = (left: Vec3, right: Vec3): number => left.x * right.x + left.y * right.y + left.z * right.z;
export const cross = (left: Vec3, right: Vec3): Vec3 => ({
  x: left.y * right.z - left.z * right.y,
  y: left.z * right.x - left.x * right.z,
  z: left.x * right.y - left.y * right.x,
});
export const length = (vector: Vec3): number => Math.sqrt(dot(vector, vector));
// a zero vector has no direction, so it stays zero as Unity's normalized does
export const normalise = (vector: Vec3): Vec3 => {
  const size = length(vector);
  return size > 0 ? scale(vector, 1 / size) : vec(0, 0, 0);
};
export const flatDistance = (left: Vec3, right: Vec3): number => Math.hypot(left.x - right.x, left.z - right.z);
// a flat distance is never under the gap along either axis, so a gap past reach settles it without the root
export function withinFlat(left: Vec3, right: Vec3, reach: number): boolean {
  const east = left.x - right.x;
  const north = left.z - right.z;
  if (Math.abs(east) > reach || Math.abs(north) > reach) return false;
  return Math.hypot(east, north) <= reach;
}

// Unity's conventions throughout: AngleAxis turns clockwise looking along the axis, and a * b applies b first.
export function axisAngle(axis: Vec3, radians: number): Quat {
  const unit = normalise(axis);
  const half = Math.sin(radians / 2);
  return { x: unit.x * half, y: unit.y * half, z: unit.z * half, w: Math.cos(radians / 2) };
}

export function multiply(left: Quat, right: Quat): Quat {
  return {
    w: left.w * right.w - left.x * right.x - left.y * right.y - left.z * right.z,
    x: left.w * right.x + left.x * right.w + left.y * right.z - left.z * right.y,
    y: left.w * right.y - left.x * right.z + left.y * right.w + left.z * right.x,
    z: left.w * right.z + left.x * right.y - left.y * right.x + left.z * right.w,
  };
}

export function rotate(rotation: Quat, vector: Vec3): Vec3 {
  const { x: axisX, y: axisY, z: axisZ, w: scalar } = rotation;
  const tx = 2 * (axisY * vector.z - axisZ * vector.y);
  const ty = 2 * (axisZ * vector.x - axisX * vector.z);
  const tz = 2 * (axisX * vector.y - axisY * vector.x);
  return {
    x: vector.x + scalar * tx + (axisY * tz - axisZ * ty),
    y: vector.y + scalar * ty + (axisZ * tx - axisX * tz),
    z: vector.z + scalar * tz + (axisX * ty - axisY * tx),
  };
}

// Unity's LookRotation: the rotation turning +Z to `direction`, with +Y as near up as it can be.
export function lookRotation(direction: Vec3): Quat {
  const forwardAxis = normalise(direction);
  const up = Math.abs(forwardAxis.y) > 0.999 ? { x: 0, y: 0, z: 1 } : { x: 0, y: 1, z: 0 };
  const rightAxis = normalise(cross(up, forwardAxis));
  const upAxis = cross(forwardAxis, rightAxis);
  const trace = rightAxis.x + upAxis.y + forwardAxis.z;
  if (trace > 0) {
    const denominator = Math.sqrt(trace + 1) * 2;
    return {
      w: denominator / 4,
      x: (upAxis.z - forwardAxis.y) / denominator,
      y: (forwardAxis.x - rightAxis.z) / denominator,
      z: (rightAxis.y - upAxis.x) / denominator,
    };
  }
  if (rightAxis.x > upAxis.y && rightAxis.x > forwardAxis.z) {
    const denominator = Math.sqrt(1 + rightAxis.x - upAxis.y - forwardAxis.z) * 2;
    return {
      w: (upAxis.z - forwardAxis.y) / denominator,
      x: denominator / 4,
      y: (upAxis.x + rightAxis.y) / denominator,
      z: (forwardAxis.x + rightAxis.z) / denominator,
    };
  }
  if (upAxis.y > forwardAxis.z) {
    const denominator = Math.sqrt(1 + upAxis.y - rightAxis.x - forwardAxis.z) * 2;
    return {
      w: (forwardAxis.x - rightAxis.z) / denominator,
      x: (upAxis.x + rightAxis.y) / denominator,
      y: denominator / 4,
      z: (forwardAxis.y + upAxis.z) / denominator,
    };
  }
  const denominator = Math.sqrt(1 + forwardAxis.z - rightAxis.x - upAxis.y) * 2;
  return {
    w: (rightAxis.y - upAxis.x) / denominator,
    x: (forwardAxis.x + rightAxis.z) / denominator,
    y: (forwardAxis.y + upAxis.z) / denominator,
    z: denominator / 4,
  };
}

// a unit rotation's inverse
export const conjugate = (rotation: Quat): Quat => ({ x: -rotation.x, y: -rotation.y, z: -rotation.z, w: rotation.w });

// How far `rotation` turns about `axis`, from -180 to 180 degrees, its tilt off that axis left out (the twist of a swing-twist split).
export function twistDegrees(rotation: Quat, axis: Vec3): number {
  const degrees = (2 * Math.atan2(dot(rotation, normalise(axis)), rotation.w) * 180) / Math.PI;
  if (degrees > 180) return degrees - 360;
  return degrees <= -180 ? degrees + 360 : degrees;
}
