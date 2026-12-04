import { useState, type ReactNode } from "react";
import { Link } from "react-router";

type Slide = { eyebrow: string; title: string; action: string; to: string };

const SLIDES: Slide[] = [
	{ eyebrow: "This week on the island", title: "Winter warmers: soups for cold evenings", action: "Shop soups", to: "/search?q=soup" },
	{ eyebrow: "Fresh from the island", title: "Oranges, apples and the whole fruit and vegetable aisle", action: "Shop fruits and vegetables", to: `/search?${new URLSearchParams({ aisle: "Fruits & Vegetables" })}` },
	{ eyebrow: "Compare before you buy", title: "Price per kg, Nutri-Score and allergens side by side", action: "Find products to compare", to: "/search" }
];

function Island() {
	return (
		<svg className="hero-art" width="440" height="260" viewBox="0 0 520 300" fill="none" aria-hidden="true" focusable="false">
			<circle cx="380" cy="80" r="46" fill="#F2C14E" />
			<path d="M0 230c60-18 120-18 180 0s120 18 180 0 110-18 160 0v70H0z" fill="#8CC3BE" />
			<path d="M120 220c40-38 120-50 200-44s130 22 160 44z" fill="#E9D3A6" />
			<path d="M290 196c-3-46 3-88 22-124" stroke="#6B4F2E" strokeWidth="10" strokeLinecap="round" />
			<path d="M312 72c-26-20-62-18-86 3 30-3 54 3 78 15M312 72c6-30 32-48 66-45-24 12-42 27-54 48M312 72c33-9 66 3 84 30-27-12-54-15-78-9" stroke="#2F6B4F" strokeWidth="13" strokeLinecap="round" strokeLinejoin="round" />
		</svg>
	);
}

export function HeroCarousel({ heading }: { heading: ReactNode }) {
	const [index, setIndex] = useState(0);
	const slide = SLIDES[index];
	const move = (step: number) => setIndex((index + step + SLIDES.length) % SLIDES.length);

	return (
		<section className="hero" aria-roledescription="carousel" aria-label="This week on Flowshopper">
			<div className="hero-inner">
				{heading}
				<div className="hero-slide" aria-roledescription="slide" aria-label={`${index + 1} of ${SLIDES.length}`} aria-live="polite">
					<p className="hero-eyebrow">{slide.eyebrow}</p>
					<p className="hero-title">{slide.title}</p>
					<Link to={slide.to} className="button button-dark button-large">{slide.action}</Link>
				</div>
				<div className="hero-controls">
					<button type="button" className="round-button" onClick={() => move(-1)}>
						<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false"><path d="m15 5-7 7 7 7" /></svg>
						<span className="visually-hidden">Previous</span>
					</button>
					<span className="hero-count">{index + 1} / {SLIDES.length}</span>
					<button type="button" className="round-button" onClick={() => move(1)}>
						<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false"><path d="m9 5 7 7-7 7" /></svg>
						<span className="visually-hidden">Next</span>
					</button>
				</div>
			</div>
			<Island />
		</section>
	);
}
