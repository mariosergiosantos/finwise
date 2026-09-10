export type RenderedEmail = {
  subject: string;
  html: string;
  text: string;
};

export type EmailTemplate<TData extends Record<string, unknown> = Record<string, unknown>> = (
  data: TData,
) => RenderedEmail;
