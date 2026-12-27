import { isValidElement, type ReactNode } from "react";

/**
 * A page now hands its data to an async feature component, which the DOM
 * renderer can't run. This calls each async component at the top of the
 * tree in turn, as the server would, and returns what's left to render.
 */
export async function renderable(node: unknown): Promise<ReactNode> {
  let element = await node;
  while (isValidElement(element) && typeof element.type === "function") {
    const next = (element.type as (props: unknown) => unknown)(element.props);
    if (!(next instanceof Promise)) break;
    element = await next;
  }
  return element as ReactNode;
}
