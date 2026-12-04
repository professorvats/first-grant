import type {
  CollisionDetection,
  KeyboardCoordinateGetter,
  Over,
} from "@dnd-kit/core";
import type { RefObject } from "react";
import { taskStatuses, type TaskStatus } from "@/lib/task-progress";

export type Insertion = { status: TaskStatus; before: string | null };
export const taskId = (id: string) => "task:" + id;
export const laneId = (status: TaskStatus) => "lane:" + status;
export const tabId = (status: TaskStatus) => "tab:" + status;

export function getInsertion(over: Over | null): Insertion | null {
  const data = over?.data.current;
  if (!data || !taskStatuses.includes(data.status)) return null;
  return { status: data.status, before: data.stepId ?? null };
}

export type Point = { x: number; y: number };

function containsPoint(node: Element, point: Point, margin = 0) {
  const rect = node.getBoundingClientRect();
  return (
    rect.width > 0 &&
    rect.height > 0 &&
    point.x >= rect.left &&
    point.x <= rect.right &&
    point.y >= rect.top - margin &&
    point.y <= rect.bottom + margin
  );
}

export function nearMobileRail(board: HTMLElement | null, point: Point | null) {
  const rail = board?.querySelector("[data-status-rail]");
  return !!(rail && point && containsPoint(rail, point, 20));
}

/** Use one hit test for the indicator and the final release, including a sticky rail. */
export function pointerDestination(
  board: HTMLElement | null,
  point: Point | null,
  active: string,
) {
  if (!board || !point) return null;
  const tab = Array.from(
    board.querySelectorAll<HTMLElement>("[data-status-tab]"),
  ).find((node) => containsPoint(node, point));
  if (tab) {
    const status = tab.dataset.statusTab as TaskStatus;
    return { id: tabId(status), status, before: null };
  }
  const lane = Array.from(
    board.querySelectorAll<HTMLElement>("[data-task-status]"),
  ).find((node) => containsPoint(node, point));
  if (!lane) return null;
  const status = lane.dataset.taskStatus as TaskStatus;
  const next = Array.from(
    lane.querySelectorAll<HTMLElement>("[data-task-id]"),
  ).find((node) => {
    if (node.dataset.taskId === active) return false;
    const rect = node.getBoundingClientRect();
    return point.y < rect.top + rect.height / 2;
  });
  const before = next?.dataset.taskId ?? null;
  return { id: before ? taskId(before) : laneId(status), status, before };
}

export function boardCollisions(
  board: RefObject<HTMLElement | null>,
  pointer: RefObject<Point | null>,
  keyboard: RefObject<Insertion | null>,
): CollisionDetection {
  return ({ active, pointerCoordinates }) => {
    const key = keyboard.current;
    if (key)
      return [{ id: key.before ? taskId(key.before) : laneId(key.status) }];
    const slot = pointerDestination(
      board.current,
      pointer.current ?? pointerCoordinates,
      active.data.current?.stepId,
    );
    return slot ? [{ id: slot.id }] : [];
  };
}

export function keyboardNavigation(
  statuses: ReadonlyMap<string, TaskStatus>,
  keyboard: RefObject<Insertion | null>,
  preview: (slot: Insertion) => void,
): KeyboardCoordinateGetter {
  return (event, { active, context, currentCoordinates }) => {
    if (
      !["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(event.code)
    )
      return;
    event.preventDefault();
    const slot = keyboard.current;
    if (!slot) return;
    const members = (s: TaskStatus) =>
      Array.from(statuses, ([id, status]) =>
        status === s && taskId(id) !== active ? id : null,
      ).filter((id): id is string => id !== null);
    const origin = members(slot.status);
    let index =
      slot.before === null
        ? origin.length
        : Math.max(0, origin.indexOf(slot.before));
    let status = slot.status;
    if (event.code === "ArrowLeft" || event.code === "ArrowRight") {
      const next =
        taskStatuses.indexOf(status) + (event.code === "ArrowLeft" ? -1 : 1);
      if (!taskStatuses[next]) return;
      status = taskStatuses[next];
    } else {
      index += event.code === "ArrowUp" ? -1 : 1;
    }
    const group = members(status);
    const before = group[Math.min(group.length, Math.max(0, index))] ?? null;
    const next = { status, before };
    keyboard.current = next;
    preview(next);
    const last = group[group.length - 1];
    const targetId = before
      ? taskId(before)
      : last
        ? taskId(last)
        : laneId(status);
    const node = context.droppableContainers.get(targetId)?.node.current;
    let rect = (
      node?.querySelector("[data-empty-drop]") ?? node
    )?.getBoundingClientRect();
    let y = rect ? (before || !last ? rect.top : rect.bottom) : 0;
    if (!rect?.width) {
      rect = context.droppableContainers
        .get(tabId(status))
        ?.node.current?.getBoundingClientRect();
      y = rect?.top ?? 0;
    }
    if (!rect?.width) return currentCoordinates;
    // Position the lifted preview at the boundary and let the sensor scroll it into view.
    return { x: rect.left, y };
  };
}
