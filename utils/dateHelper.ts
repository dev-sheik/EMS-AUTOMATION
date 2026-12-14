export const dateHelper = {
  nowISO: (): string => new Date().toISOString(),
  timestamp: (): string => new Date().toISOString().replace(/[:.]/g, '-'),
  addDays: (days: number, from: Date = new Date()): Date => {
    const d = new Date(from);
    d.setDate(d.getDate() + days);
    return d;
  },
  format: (d: Date): string => d.toISOString().slice(0, 10),
};
