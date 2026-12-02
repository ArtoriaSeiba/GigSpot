import { Prisma } from "@prisma/client";
import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { z } from "zod";
import { authOptions } from "@/lib/auth";
import { getBandContext } from "@/lib/band-context";
import { prisma } from "@/lib/prisma";
import { taskAssigneeIds, toTitleCase } from "@/lib/utils";

const taskIdSchema = z.string().min(1).max(191);
const taskFields = z.object({
  taskId: taskIdSchema.optional(),
  title: z.string().trim().min(1).max(191),
  assignedTo: z.string().max(191).nullish(),
  dueDate: z.union([z.iso.date(), z.literal("")]).nullish(),
});
const statusUpdate = z.object({
  taskId: taskIdSchema,
  status: z.enum(["PENDING", "IN_PROGRESS", "COMPLETED"]),
});
const notFound = () => NextResponse.json({ error: "Task not found" }, { status: 404 });

export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const member = await getBandContext(session.user.id);
  if (!member) return NextResponse.json({ error: "No band found" }, { status: 404 });

  const tasks = await prisma.task.findMany({
    where: { bandId: member.bandId },
    orderBy: { createdAt: "desc" },
  });
  return NextResponse.json(tasks);
}

async function saveTask(req: Request, edit: boolean) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const member = await getBandContext(session.user.id, true);
  if (!member) return NextResponse.json({ error: "Only band admins can save tasks." }, { status: 403 });
  const parsed = taskFields.safeParse(await req.json().catch(() => null));
  if (!parsed.success || (edit && !parsed.data.taskId)) {
    return NextResponse.json({ error: "Check the task title, due date, and assignees." }, { status: 400 });
  }
  const { taskId, title, dueDate, assignedTo } = parsed.data;
  const bandId = member.bandId;
  const where = { id: taskId, bandId };

  try {
    const existing = edit ? await prisma.task.findUnique({ where, select: { assignedTo: true } }) : null;
    if (edit && !existing) return notFound();
    const assignees = [...new Set(taskAssigneeIds(assignedTo))];
    const previous = new Set(taskAssigneeIds(existing?.assignedTo));
    const added = assignees.filter((id) => !previous.has(id));
    if (added.length) {
      const matches = await prisma.bandMember.findMany({
        where: { bandId, userId: { in: added } },
        select: { userId: true },
      });
      const memberIds = new Set(matches.map(({ userId }) => userId));
      if (added.some((id) => !memberIds.has(id))) {
        return NextResponse.json({ error: "Choose assignees from this band." }, { status: 400 });
      }
    }

    const data = { title: toTitleCase(title), assignedTo: assignees.join(",") || null, dueDate: dueDate ? new Date(dueDate) : null };
    const task = edit
      ? await prisma.task.update({ where, data })
      : await prisma.task.create({ data: { ...data, bandId } });
    return NextResponse.json(task, { status: edit ? 200 : 201 });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025") return notFound();
    console.error("Task save failed", error);
    return NextResponse.json({ error: "Could not save the task." }, { status: 500 });
  }
}

export function POST(req: Request) {
  return saveTask(req, false);
}

export function PUT(req: Request) {
  return saveTask(req, true);
}

export async function PATCH(req: Request) {
  const session = await getServerSession(authOptions);
  const userId = session?.user?.id;
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const member = await getBandContext(userId);
  if (!member) return NextResponse.json({ error: "No band found" }, { status: 404 });
  const parsed = statusUpdate.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Choose a valid task status." }, { status: 400 });

  const { taskId, status } = parsed.data;
  const where = { id: taskId, bandId: member.bandId };
  try {
    const existing = await prisma.task.findUnique({ where, select: { assignedTo: true } });
    if (!existing) return notFound();
    const isAdmin = member.bandRole === "ADMIN";
    if (!isAdmin && !taskAssigneeIds(existing.assignedTo).includes(userId)) {
      return NextResponse.json({ error: "Only admins and assigned members can update task progress." }, { status: 403 });
    }

    const task = await prisma.task.update({
      where: isAdmin ? where : { ...where, assignedTo: existing.assignedTo },
      data: { status },
    });
    return NextResponse.json(task);
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025") {
      return NextResponse.json({ error: "Task changed. Refresh and try again." }, { status: 409 });
    }
    console.error("Task status update failed", error);
    return NextResponse.json({ error: "Could not update task status." }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const member = await getBandContext(session.user.id, true);
  if (!member) return NextResponse.json({ error: "Only band admins can delete tasks." }, { status: 403 });
  const body = await req.json().catch(() => null);
  const taskId = taskIdSchema.safeParse(body?.taskId);
  if (!taskId.success) return NextResponse.json({ error: "Choose a task to delete." }, { status: 400 });

  try {
    const { count } = await prisma.task.deleteMany({ where: { id: taskId.data, bandId: member.bandId } });
    return count ? NextResponse.json({ success: true }) : notFound();
  } catch (error) {
    console.error("Task delete failed", error);
    return NextResponse.json({ error: "Could not delete the task." }, { status: 500 });
  }
}
