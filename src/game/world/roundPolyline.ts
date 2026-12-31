import * as THREE from 'three';

interface RoundedCorner {
  index: number;
  turn: number;
  trim: number;
}

export function roundPolyline(
  source: THREE.Vector2[],
  minimumRadius: number,
  maxSampleLength: number,
  protectedStartPoints = 0,
  protectedEndPoints = 0
): THREE.Vector2[] {
  const points = source.filter(
    (point, index) => index === 0 || point.distanceTo(source[index - 1]) > 1
  ).map((point) => point.clone());
  if (points.length < 3) return points;

  const getCorners = (): Map<number, RoundedCorner> => {
    const corners = new Map<number, RoundedCorner>();
    for (let index = 1; index < points.length - 1; index += 1) {
      if (
        index < protectedStartPoints ||
        index >= points.length - protectedEndPoints
      ) continue;
      const incoming = points[index].clone().sub(points[index - 1]).normalize();
      const outgoing = points[index + 1].clone().sub(points[index]).normalize();
      const turn = Math.atan2(
        incoming.x * outgoing.y - incoming.y * outgoing.x,
        incoming.dot(outgoing)
      );
      if (Math.abs(turn) < 0.015 || Math.abs(turn) > Math.PI - 0.015) continue;
      corners.set(index, {
        index,
        turn,
        trim: minimumRadius * Math.tan(Math.abs(turn) * 0.5),
      });
    }
    return corners;
  };

  while (points.length > 2) {
    const corners = getCorners();
    let removeIndex = -1;
    for (let index = 0; index < points.length - 1; index += 1) {
      const length = points[index].distanceTo(points[index + 1]);
      const start = corners.get(index);
      const end = corners.get(index + 1);
      if ((start?.trim ?? 0) + (end?.trim ?? 0) <= length * 0.9) continue;
      if (!start) removeIndex = end?.index ?? -1;
      else if (!end) removeIndex = start.index;
      else removeIndex =
        Math.abs(start.turn) <= Math.abs(end.turn) ? start.index : end.index;
      break;
    }
    if (removeIndex < 0) break;
    points.splice(removeIndex, 1);
  }

  const corners = getCorners();
  const rounded: THREE.Vector2[] = [points[0].clone()];
  for (let index = 1; index < points.length - 1; index += 1) {
    const corner = corners.get(index);
    if (!corner) {
      rounded.push(points[index].clone());
      continue;
    }
    const incoming = points[index].clone().sub(points[index - 1]).normalize();
    const outgoing = points[index + 1].clone().sub(points[index]).normalize();
    const entry = points[index].clone().addScaledVector(incoming, -corner.trim);
    const exit = points[index].clone().addScaledVector(outgoing, corner.trim);
    const center = entry.clone().add(
      new THREE.Vector2(-incoming.y, incoming.x)
        .multiplyScalar(Math.sign(corner.turn) * minimumRadius)
    );
    const startAngle = Math.atan2(entry.y - center.y, entry.x - center.x);
    const steps = Math.max(
      1,
      Math.ceil((Math.abs(corner.turn) * minimumRadius) / maxSampleLength)
    );
    for (let step = 0; step <= steps; step += 1) {
      const angle = startAngle + corner.turn * (step / steps);
      rounded.push(
        new THREE.Vector2(
          center.x + Math.cos(angle) * minimumRadius,
          center.y + Math.sin(angle) * minimumRadius
        )
      );
    }
    rounded[rounded.length - 1].copy(exit);
  }
  rounded.push(points[points.length - 1].clone());
  return rounded;
}
