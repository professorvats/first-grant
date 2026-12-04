"use client";

import { useDroppable } from "@dnd-kit/core";
import { SortableContext, useSortable } from "@dnd-kit/sortable";
import {
  Bot,
  Building2,
  Check,
  Circle,
  CircleDot,
  GripVertical,
  ListPlus,
  ShieldCheck,
  UserRound,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
} from "@/components/ui/select";
import {
  statusLabels,
  taskStatuses,
  type TaskStatus,
} from "@/lib/task-progress";
import type { Step } from "@/lib/types";
import { laneId, tabId, taskId, type Insertion } from "./task-board-drag";
import styles from "./TaskBoard.module.css";

const ownerIcons = {
  Developer: UserRound,
  Agent: Bot,
  Provider: Building2,
  "Workspace admin": ShieldCheck,
};
const statusIcons = { todo: Circle, "in-progress": CircleDot, done: Check };
const emptyGroups = {
  todo: "No tasks left to start.",
  "in-progress": "Drop a task here to start.",
  done: "Drop completed tasks here.",
};
const fixedTargets = () => null;
export type CardActions = {
  onOpen: (id: string) => void;
  onMove: (step: Step, destination: TaskStatus) => void;
};

function Owner({ step }: { step: Step }) {
  const Icon = ownerIcons[step.owner];
  return (
    <span className={styles.owner}>
      <Icon aria-hidden="true" />
      {step.owner}
    </span>
  );
}

export function LiftedTask({ step }: { step: Step }) {
  return (
    <Card className={styles.lifted} data-task-drag-overlay aria-hidden="true">
      <GripVertical className={styles.previewGrip} />
      <div>
        <strong>{step.title}</strong>
        <Owner step={step} />
      </div>
    </Card>
  );
}

function TaskCard({
  step,
  status,
  fixedLabel,
  insert,
  onOpen,
  onMove,
}: CardActions & {
  step: Step;
  status: TaskStatus;
  fixedLabel?: string;
  insert: boolean;
}) {
  const FixedIcon = fixedLabel === "Verified" ? Check : Bot;
  // Geometry stays stable while the insertion line marks the new position.
  const drag = useSortable({
    id: taskId(step.id),
    disabled: { draggable: !!fixedLabel, droppable: false },
    data: { type: "task", stepId: step.id, status },
  });
  return (
    <li ref={drag.setNodeRef} data-task-id={step.id} className={styles.item}>
      {insert && (
        <div className={styles.insert} data-task-insertion aria-hidden="true" />
      )}
      <Card
        className={styles.card}
        style={fixedLabel ? { cursor: "default" } : undefined}
        data-lifted={drag.isDragging || undefined}
        onPointerDown={(event) => {
          if (
            !fixedLabel &&
            event.pointerType === "mouse" &&
            !(event.target as Element).closest(
              "[data-task-grip],[role=combobox]",
            )
          ) {
            drag.listeners?.onPointerDown?.(event);
          }
        }}
      >
        {fixedLabel ? (
          <FixedIcon
            aria-hidden="true"
            className="mx-auto mt-1.5 size-4 text-primary"
          />
        ) : (
          <Button
            ref={drag.setActivatorNodeRef}
            variant="ghost"
            size="icon-sm"
            type="button"
            {...drag.attributes}
            {...drag.listeners}
            data-task-grip
            className={styles.grip}
            aria-label={"Drag " + step.title}
            title="Drag to reorder or change status"
          >
            <GripVertical aria-hidden="true" />
          </Button>
        )}
        <Button
          type="button"
          variant="link"
          className={styles.title}
          data-task-open
          aria-label={"Open " + step.title}
          onClick={() => onOpen(step.id)}
        >
          {step.title}
        </Button>
        <div className={styles.cardFooter}>
          <Owner step={step} />
          {fixedLabel ? (
            <span className={styles.owner}>{fixedLabel}</span>
          ) : (
            <Select
              value={status}
              onValueChange={(value) => onMove(step, value as TaskStatus)}
            >
              <SelectTrigger
                size="sm"
                aria-label={"Move " + step.title}
                className={styles.move}
              >
                <span>Move</span>
              </SelectTrigger>
              <SelectContent position="popper" align="end">
                {taskStatuses.map((s) => (
                  <SelectItem key={s} value={s}>
                    {statusLabels[s]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </div>
      </Card>
    </li>
  );
}

export function StatusTab({
  status,
  count,
  selected,
  hovered,
  onSelect,
}: {
  status: TaskStatus;
  count: number;
  selected: boolean;
  hovered: boolean;
  onSelect: () => void;
}) {
  const { setNodeRef } = useDroppable({
    id: tabId(status),
    data: { type: "tab", status },
  });
  return (
    <Button
      ref={setNodeRef}
      type="button"
      variant="ghost"
      size="sm"
      data-status-tab={status}
      aria-pressed={selected}
      onClick={onSelect}
      data-hovered={hovered || undefined}
    >
      {statusLabels[status]}
      <span>{count}</span>
    </Button>
  );
}

export function TaskLane({
  status,
  steps,
  verified,
  checkId,
  checkLabel,
  watchingId,
  selected,
  dragging,
  insertion,
  onOpen,
  onMove,
}: CardActions & {
  status: TaskStatus;
  steps: Step[];
  verified: ReadonlySet<string>;
  checkId?: string;
  checkLabel: string;
  watchingId?: string;
  selected: boolean;
  dragging: boolean;
  insertion: Insertion | null;
}) {
  const { setNodeRef } = useDroppable({
    id: laneId(status),
    data: { type: "lane", status },
  });
  const Icon = statusIcons[status];
  const targeted = insertion?.status === status;
  return (
    <section
      ref={setNodeRef}
      className={styles.column}
      aria-label={statusLabels[status]}
      data-task-status={status}
      data-active={selected}
      data-targeted={targeted || undefined}
    >
      <h3 className={styles.columnTitle}>
        <Icon aria-hidden="true" className={styles.statusIcon} />
        {statusLabels[status]}
        <Badge variant="secondary" className={styles.count}>
          {steps.length}
        </Badge>
      </h3>
      <SortableContext
        items={steps.map((s) => taskId(s.id))}
        strategy={fixedTargets}
      >
        {steps.length ? (
          <ul className={styles.tasks}>
            {steps.map((step) => (
              <TaskCard
                key={step.id}
                step={step}
                fixedLabel={
                  step.id === watchingId
                    ? "Watching"
                    : step.id === checkId
                    ? checkLabel
                    : verified.has(step.id)
                      ? "Verified"
                      : undefined
                }
                status={status}
                insert={targeted && insertion.before === step.id}
                onOpen={onOpen}
                onMove={onMove}
              />
            ))}
            {targeted && !insertion.before && (
              <li role="presentation" className={styles.endSlot}>
                <div
                  className={styles.insert}
                  data-task-insertion
                  aria-hidden="true"
                />
              </li>
            )}
          </ul>
        ) : (
          <div
            className={styles.empty}
            data-empty-drop
            data-task-insertion={targeted || undefined}
          >
            <ListPlus aria-hidden="true" />
            <p>{dragging ? "Drop task here" : emptyGroups[status]}</p>
          </div>
        )}
      </SortableContext>
    </section>
  );
}
