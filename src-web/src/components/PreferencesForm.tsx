import { useId, useState, type FormEvent, type ReactNode } from "react";
import { dietName } from "~/lib/product";
import { ALLERGENS, CATEGORIES, DIETS, type Allergen, type Category, type Diet, type TextSize, type Villager } from "~/types";

type Props = {
	villager: Villager;
	submitLabel: string;
	onSubmit: (villager: Villager) => Promise<void>;
	intro?: ReactNode;
};

const capitalize = (value: string) => value.charAt(0).toUpperCase() + value.slice(1);

function toggle<T>(list: T[], value: T) {
	return list.includes(value) ? list.filter((v) => v !== value) : [...list, value];
}

function CheckboxGroup<T extends string>({ legend, help, options, selected, onChange, label }: {
	legend: string;
	help?: string;
	options: readonly T[];
	selected: T[];
	onChange: (next: T[]) => void;
	label: (value: T) => string;
}) {
	const id = useId();
	return (
		<fieldset className="fieldset" aria-describedby={help ? `${id}-help` : undefined}>
			<legend>{legend}</legend>
			{help && <p id={`${id}-help`} className="help">{help}</p>}
			<div className="choice-grid">
				{options.map((option) => (
					<div className="choice" key={option}>
						<input
							id={`${id}-${option}`}
							type="checkbox"
							checked={selected.includes(option)}
							onChange={() => onChange(toggle(selected, option))}
						/>
						<label htmlFor={`${id}-${option}`}>{label(option)}</label>
					</div>
				))}
			</div>
		</fieldset>
	);
}

export function PreferencesForm({ villager, submitLabel, onSubmit, intro }: Props) {
	const [draft, setDraft] = useState<Villager>(villager);
	const [status, setStatus] = useState<"idle" | "saving" | "error">("idle");
	const id = useId();

	const setPreferences = (patch: Partial<Villager["preferences"]>) => setDraft({ ...draft, preferences: { ...draft.preferences, ...patch } });

	const submit = async (event: FormEvent) => {
		event.preventDefault();
		setStatus("saving");
		try {
			await onSubmit({ ...draft, onboarded: true });
			setStatus("idle");
		} catch {
			setStatus("error");
		}
	};

	return (
		<form className="stack" onSubmit={submit} noValidate>
			{intro}
			<CheckboxGroup<Allergen>
				legend="Allergies: products to avoid"
				help="We never suggest a product that lists one of these allergens, and we warn you on its page. We use this only for that."
				options={ALLERGENS}
				selected={draft.preferences.allergens}
				onChange={(allergens) => setPreferences({ allergens })}
				label={capitalize}
			/>
			<CheckboxGroup<Diet>
				legend="Diet"
				help="Suggested food will match the diets you tick."
				options={DIETS}
				selected={draft.preferences.diets}
				onChange={(diets) => setPreferences({ diets })}
				label={dietName}
			/>
			<CheckboxGroup<Category>
				legend="Favorite aisles"
				help="Used to pick your first suggestions, before you have orders."
				options={CATEGORIES}
				selected={draft.preferences.favoriteCategories}
				onChange={(favoriteCategories) => setPreferences({ favoriteCategories })}
				label={(value) => value}
			/>
			<fieldset className="fieldset">
				<legend>Suggestions and your data</legend>
				<div className="choice choice-wide">
					<input
						id={`${id}-personalization`}
						type="checkbox"
						checked={draft.consents.personalization}
						onChange={(e) => setDraft({ ...draft, consents: { ...draft.consents, personalization: e.target.checked } })}
						aria-describedby={`${id}-personalization-help`}
					/>
					<label htmlFor={`${id}-personalization`}>Suggest products for me, based on my orders and what I look at</label>
				</div>
				<p id={`${id}-personalization-help`} className="help">If you leave this off, you still see the products that are popular on the island.</p>
				<div className="choice choice-wide">
					<input
						id={`${id}-analytics`}
						type="checkbox"
						checked={draft.consents.analytics}
						onChange={(e) => setDraft({ ...draft, consents: { ...draft.consents, analytics: e.target.checked } })}
						aria-describedby={`${id}-analytics-help`}
					/>
					<label htmlFor={`${id}-analytics`}>Count which parts of the store I use, to help improve it</label>
				</div>
				<p id={`${id}-analytics-help`} className="help">You can change both choices at any time on this page.</p>
			</fieldset>
			<fieldset className="fieldset">
				<legend>Display</legend>
				<fieldset className="fieldset-inner">
					<legend>Text size</legend>
					<div className="choice-row">
						{(["normal", "large", "larger"] as TextSize[]).map((size) => (
							<div className="choice" key={size}>
								<input
									id={`${id}-size-${size}`}
									type="radio"
									name={`${id}-size`}
									checked={draft.display.textSize === size}
									onChange={() => setDraft({ ...draft, display: { ...draft.display, textSize: size } })}
								/>
								<label htmlFor={`${id}-size-${size}`}>{capitalize(size)}</label>
							</div>
						))}
					</div>
				</fieldset>
				<div className="choice choice-wide">
					<input
						id={`${id}-fewer`}
						type="checkbox"
						checked={draft.display.fewerSuggestions}
						onChange={(e) => setDraft({ ...draft, display: { ...draft.display, fewerSuggestions: e.target.checked } })}
					/>
					<label htmlFor={`${id}-fewer`}>Show fewer suggestions (3 instead of 5)</label>
				</div>
			</fieldset>
			{status === "error" && <p className="error" role="alert">Your choices could not be saved. Please try again.</p>}
			<div>
				<button type="submit" className="button button-primary button-large" disabled={status === "saving"}>
					{status === "saving" ? "Saving…" : submitLabel}
				</button>
			</div>
		</form>
	);
}
