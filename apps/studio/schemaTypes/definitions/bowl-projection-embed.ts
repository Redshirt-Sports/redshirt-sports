import { Trophy } from "lucide-react";
import { defineField, defineType } from "sanity";

import {
  BowlProjectionEmbedInput,
  BowlProjectionIdInput,
} from "@/components/bowl-projection-input";
import { PROJECTION_ID_PATTERN } from "@/utils/bowl-projections";

/**
 * A published bowl projection from the admin app. Projections live in
 * Postgres, so the block stores the projection id, picked from the site's
 * list of published projections, plus its name for the preview.
 */
export const bowlProjectionEmbed = defineType({
  name: "bowlProjectionEmbed",
  type: "object",
  title: "Bowl Projection",
  icon: Trophy,
  components: { input: BowlProjectionEmbedInput },
  fields: [
    defineField({
      name: "projectionId",
      type: "string",
      title: "Projection",
      description:
        "Published projections and official lineups. Drafts don't show on the site, so they aren't listed.",
      components: { input: BowlProjectionIdInput },
      validation: (rule) =>
        rule.required().regex(PROJECTION_ID_PATTERN, { name: "embed ID" }),
    }),
    defineField({
      name: "label",
      type: "string",
      title: "Projection name",
      hidden: true,
      readOnly: true,
    }),
    defineField({
      name: "caption",
      type: "string",
      title: "Caption",
    }),
  ],
  preview: {
    select: {
      caption: "caption",
      label: "label",
      projectionId: "projectionId",
    },
    prepare({ caption, label, projectionId }) {
      return {
        title: caption || label || "Bowl projection",
        subtitle: caption ? label : label ? undefined : projectionId,
        media: Trophy,
      };
    },
  },
});
