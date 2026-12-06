import { Trophy } from "lucide-react";
import { defineField, defineType } from "sanity";

/**
 * A published bowl projection from the admin app. Projections live in
 * Postgres, so the block stores the projection id ("Copy embed ID" on the
 * projection's admin page).
 */
export const bowlProjectionEmbed = defineType({
  name: "bowlProjectionEmbed",
  type: "object",
  title: "Bowl Projection",
  icon: Trophy,
  fields: [
    defineField({
      name: "projectionId",
      type: "string",
      title: "Projection embed ID",
      description:
        "From admin → Bowl projections → the projection → Copy embed ID. Only published projections show on the site.",
      validation: (rule) =>
        rule
          .required()
          .regex(
            /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
            { name: "embed ID" },
          ),
    }),
    defineField({
      name: "caption",
      type: "string",
      title: "Caption",
    }),
  ],
  preview: {
    select: { caption: "caption", projectionId: "projectionId" },
    prepare({ caption, projectionId }) {
      return {
        title: caption || "Bowl projection",
        subtitle: projectionId,
        media: Trophy,
      };
    },
  },
});
