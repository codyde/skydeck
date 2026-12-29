// Skydeck's button, in place of Pi's: the same three ranks, drawn as `frost.module.css` has them.
import type { ComponentProps } from "react";
import frost from "./frost.module.css";

export function Button({
	hierarchy = "secondary",
	pending = false,
	disabled = false,
	type = "button",
	...rest
}: ComponentProps<"button"> & {
	readonly hierarchy?: "primary" | "secondary" | "tertiary";
	readonly pending?: boolean;
}) {
	const rank = hierarchy === "primary" ? frost.main : hierarchy === "tertiary" ? frost.quiet : "";
	return (
		<button
			{...rest}
			aria-busy={pending}
			className={`${frost.button} ${rank}`}
			disabled={disabled || pending}
			type={type}
		/>
	);
}
