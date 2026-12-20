import { HolidayGreetings } from "@/components/mail/holiday-greetings";
import { guardAdminPage } from "@/lib/admin-page-guard";
import { getHolidayAdminData } from "@/lib/actions/holiday-actions";

export const dynamic = "force-dynamic";

export default async function Page() {
  await guardAdminPage("manage_communications");
  return <HolidayGreetings initial={await getHolidayAdminData()} />;
}
