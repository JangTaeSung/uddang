export type PublicMail = {
  id: string;
  filename: string;
  subject: string;
  fromName: string;
  fromEmail: string;
  to: string;
  cc: string;
  date: string | null;
  dateRaw: string;
  body: string;
  preview: string;
  handled: boolean;
  replied: boolean;
  held: boolean;
  deletedAt: string | null;
  addedAt: number;
};
