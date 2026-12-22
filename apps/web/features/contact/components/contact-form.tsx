"use client";

import { Button } from "@redshirt-sports/ui/components/button";
import { Input } from "@redshirt-sports/ui/components/input";
import { Label } from "@redshirt-sports/ui/components/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@redshirt-sports/ui/components/select";
import { whenSelected } from "@redshirt-sports/ui/lib/utils";
import { type ChangeEvent, type FormEvent, useState } from "react";
import { z } from "zod";

const TOPICS = [
  "General",
  "News tip",
  "Correction",
  "Advertising & partnerships",
  "Poll & voter inquiry",
] as const;

type Topic = (typeof TOPICS)[number];

const contactSchema = z.object({
  name: z.string().trim().min(1, "Enter your name."),
  email: z.email("Enter an email address like name@example.com."),
  articleUrl: z
    .url("Enter a full link, starting with https://.")
    .or(z.literal("")),
  message: z.string().trim().min(1, "Write a message."),
});

type Field = keyof z.infer<typeof contactSchema>;
type FieldErrors = Partial<Record<Field, string>>;

/** Order on screen: the first of these with an error takes focus. */
const FIELD_IDS: Record<Field, string> = {
  name: "contact-name",
  email: "contact-email",
  articleUrl: "contact-url",
  message: "contact-message",
};

function FieldError({ field, errors }: { field: Field; errors: FieldErrors }) {
  const error = errors[field];
  return error ? (
    <p id={`${FIELD_IDS[field]}-error`} className="text-sm text-destructive">
      {error}
    </p>
  ) : null;
}

function errorProps(field: Field, errors: FieldErrors) {
  return errors[field]
    ? {
        "aria-invalid": true,
        "aria-describedby": `${FIELD_IDS[field]}-error`,
      }
    : {};
}

export function ContactForm({ contactEmail }: { contactEmail: string }) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [topic, setTopic] = useState<Topic>("General");
  const [articleUrl, setArticleUrl] = useState("");
  const [message, setMessage] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const parsed = contactSchema.safeParse({
      name,
      email: email.trim(),
      articleUrl: articleUrl.trim(),
      message,
    });
    if (!parsed.success) {
      const found: FieldErrors = {};
      for (const issue of parsed.error.issues) {
        found[issue.path[0] as Field] ??= issue.message;
      }
      setErrors(found);
      setSubmitted(false);
      const inOrder = Object.keys(FIELD_IDS) as Field[];
      const first = inOrder.filter((field) => found[field])[0] as Field;
      document.getElementById(FIELD_IDS[first])?.focus();
      return;
    }
    setErrors({});
    const subject = encodeURIComponent(topic);
    const body = encodeURIComponent(
      [
        `Name: ${name}`,
        `Email: ${email}`,
        `Topic: ${topic}`,
        articleUrl ? `Article URL: ${articleUrl}` : null,
        "",
        message,
      ]
        .filter((line) => line !== null)
        .join("\n"),
    );
    window.location.href = `mailto:${contactEmail}?subject=${subject}&body=${body}`;
    setSubmitted(true);
  }

  return (
    <div>
      <form
        className="grid gap-4 rounded-xl border bg-card p-5"
        aria-labelledby="contact-form-heading"
        onSubmit={handleSubmit}
        noValidate
      >
        <h3
          id="contact-form-heading"
          className="font-display text-2xl font-extrabold"
        >
          Send a message
        </h3>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="grid gap-1.5">
            <Label htmlFor="contact-name">
              Name{" "}
              <span className="text-primary" aria-hidden>
                *
              </span>
            </Label>
            <Input
              id="contact-name"
              name="name"
              autoComplete="name"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              {...errorProps("name", errors)}
            />
            <FieldError field="name" errors={errors} />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="contact-email">
              Email address{" "}
              <span className="text-primary" aria-hidden>
                *
              </span>
            </Label>
            <Input
              id="contact-email"
              name="email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              {...errorProps("email", errors)}
            />
            <FieldError field="email" errors={errors} />
          </div>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="contact-topic">
            Topic{" "}
            <span className="text-primary" aria-hidden>
              *
            </span>
          </Label>
          <Select
            value={topic}
            onValueChange={whenSelected((value: string) =>
              setTopic(value as Topic),
            )}
          >
            <SelectTrigger id="contact-topic" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {TOPICS.map((option) => (
                <SelectItem key={option} value={option}>
                  {option}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="contact-url">
            Article URL{" "}
            <span className="font-normal text-muted-foreground">
              (optional, for corrections)
            </span>
          </Label>
          <Input
            id="contact-url"
            name="url"
            type="url"
            inputMode="url"
            placeholder="https://example.com/your-story"
            value={articleUrl}
            onChange={(e) => setArticleUrl(e.target.value)}
            {...errorProps("articleUrl", errors)}
          />
          <FieldError field="articleUrl" errors={errors} />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="contact-message">
            Message{" "}
            <span className="text-primary" aria-hidden>
              *
            </span>
          </Label>
          <textarea
            id="contact-message"
            name="message"
            rows={5}
            required
            maxLength={2000}
            value={message}
            onChange={(event: ChangeEvent<HTMLTextAreaElement>) =>
              setMessage(event.target.value)
            }
            aria-invalid={errors.message ? true : undefined}
            aria-describedby={
              errors.message
                ? "contact-message-error contact-message-hint"
                : "contact-message-hint"
            }
            className="border-input placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-ring/50 aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 aria-invalid:border-destructive dark:bg-input/30 flex field-sizing-content min-h-16 w-full rounded-md border bg-transparent px-3 py-2 text-base shadow-xs transition-[color,box-shadow] outline-none focus-visible:ring-[3px] disabled:cursor-not-allowed disabled:opacity-50 md:text-sm"
          />
          <FieldError field="message" errors={errors} />
          <p
            id="contact-message-hint"
            className="text-sm text-muted-foreground"
          >
            Up to 2,000 characters.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit">Send message</Button>
          <p className="text-sm text-muted-foreground">
            Opens your email app with the message pre-filled.
          </p>
        </div>
      </form>
      {submitted ? (
        <div
          role="status"
          className="mt-4 rounded-xl border border-up/40 bg-up/5 p-4 text-sm"
        >
          <div className="font-semibold">Ready to send</div>
          <p className="text-muted-foreground">
            If your mail app did not open, email us at {contactEmail} with your
            topic in the subject line.
          </p>
        </div>
      ) : null}
    </div>
  );
}
