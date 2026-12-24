import type { CustomFestivalDto } from "@/lib/schemas/calendar";

function dateOnly(value: Date) {
  return value.toISOString().slice(0, 10);
}

type FestivalDbRecord = {
  id: string;
  userId: string;
  name: string;
  startDate: Date;
  endDate: Date;
  scope: "PERSONAL" | "PUBLIC";
  createdAt: Date;
  updatedAt: Date;
};

export function toFestivalDto(festival: FestivalDbRecord, canManage: boolean): CustomFestivalDto {
  return {
    id: festival.id,
    name: festival.name,
    startDate: dateOnly(festival.startDate),
    endDate: dateOnly(festival.endDate),
    scope: festival.scope,
    canManage,
    createdAt: festival.createdAt.toISOString(),
    updatedAt: festival.updatedAt.toISOString(),
  };
}

export function toDateOnlyDate(value: string) {
  return new Date(`${value}T00:00:00.000Z`);
}
