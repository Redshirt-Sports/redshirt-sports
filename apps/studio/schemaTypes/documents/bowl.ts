import { Trophy } from "lucide-react";
import { defineArrayMember, defineField, defineType } from "sanity";

import { createSlug, isUniqueWithinType } from "@/utils/slug";
import { uniqueName } from "@/utils/unique-name";

/**
 * A postseason bowl. One document per bowl for as long as it exists: a new
 * title sponsor is an edit here, not a new document. Each season's bowl list
 * in the admin app copies the name and logo in effect when it is set up, so
 * renaming the bowl later never changes how past seasons show it.
 */
export const bowl = defineType({
  name: "bowl",
  title: "Bowl",
  type: "document",
  icon: Trophy,
  fields: [
    defineField({
      name: "name",
      type: "string",
      description:
        'Its current full name, sponsor included: "Cheez-It Citrus Bowl". Past seasons keep the name they were set up with.',
      validation: (rule) => [
        rule.required().error("A bowl needs a name."),
        rule.custom(
          uniqueName({ type: "bowl", label: "bowl", against: ["name"] }),
        ),
      ],
    }),
    defineField({
      name: "shortName",
      type: "string",
      description:
        'Without the sponsor or "Bowl", for tight spaces: "Citrus", "Famous Idaho Potato".',
      validation: (rule) => rule.required().error("Add the short name."),
    }),
    defineField({
      name: "slug",
      title: "URL segment",
      type: "slug",
      description: "Stays the same through sponsor changes.",
      options: {
        source: "shortName",
        maxLength: 96,
        slugify: createSlug,
        isUnique: isUniqueWithinType,
      },
      validation: (rule) =>
        rule.required().error("A bowl needs a URL segment."),
    }),
    defineField({
      name: "sport",
      type: "reference",
      to: [{ type: "sport" }],
      options: { disableNew: true },
      validation: (rule) => rule.required().error("Pick the sport."),
    }),
    defineField({
      name: "logo",
      type: "image",
      description: "The current logo. Past seasons keep the logo they had.",
      options: { hotspot: true },
      fields: [
        defineField({
          name: "alt",
          title: "Alt text",
          type: "string",
          description: 'e.g. "Citrus Bowl logo".',
        }),
      ],
    }),
    defineField({
      name: "stadium",
      type: "string",
      description: 'Its usual home: "Camping World Stadium".',
    }),
    defineField({
      name: "city",
      type: "string",
      description: '"Orlando, Fla."',
    }),
    defineField({
      name: "tieIns",
      title: "Conference tie-ins",
      type: "array",
      description:
        "Conferences with a contracted spot, shown as a hint while picking teams.",
      of: [
        defineArrayMember({
          type: "reference",
          to: [{ type: "conference" }],
          options: { disableNew: true },
        }),
      ],
      validation: (rule) => rule.unique(),
    }),
    defineField({
      name: "retired",
      type: "boolean",
      description:
        "No longer played. Kept for past seasons; left out when a new season's bowls are set up.",
      initialValue: false,
    }),
  ],
  orderings: [
    {
      title: "Name",
      name: "nameAsc",
      by: [{ field: "name", direction: "asc" }],
    },
  ],
  preview: {
    select: {
      title: "name",
      city: "city",
      retired: "retired",
      media: "logo",
    },
    prepare({ title, city, retired, media }) {
      return {
        title,
        subtitle: [city, retired ? "Retired" : null]
          .filter(Boolean)
          .join(" · "),
        media: media ?? Trophy,
      };
    },
  },
});
