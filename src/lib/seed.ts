import { dbExec } from "./db";

export async function clearAllData(): Promise<void> {
  await dbExec(`
    DELETE FROM health_checks;
    DELETE FROM project_links;
    DELETE FROM renewals;
    DELETE FROM projects;
    DELETE FROM sent_alerts;
  `);
}
