import type { ReactNode } from "react";
import { BrowserRouter, Navigate, Route, Routes, useLocation } from "react-router";
import type { StoreApi } from "~/api/store";
import { Layout, PageTitle } from "~/components/Layout";
import { CartPage } from "~/pages/CartPage";
import { CheckoutPage } from "~/pages/CheckoutPage";
import { PaymentCancelPage, PaymentSuccessPage } from "~/pages/PaymentReturnPage";
import { ComparePage } from "~/pages/ComparePage";
import { HomePage } from "~/pages/HomePage";
import { MyDataPage } from "~/pages/MyDataPage";
import { NotFoundPage } from "~/pages/NotFoundPage";
import { ProductPage } from "~/pages/ProductPage";
import { ProfilePage } from "~/pages/ProfilePage";
import { SearchPage } from "~/pages/SearchPage";
import { SignInPage } from "~/pages/SignInPage";
import { WelcomePage } from "~/pages/WelcomePage";
import { AnnouncerProvider } from "~/state/announcer";
import { CartProvider } from "~/state/cart";
import { CompareProvider } from "~/state/compare";
import { EventsProvider } from "~/state/events";
import { SessionProvider, useSession } from "~/state/session";
import { StoreProvider, useStore } from "~/state/store";

function Screen() {
	const { status, error, refreshCatalog } = useStore();
	const session = useSession();
	const location = useLocation();

	if (status === "error") {
		return (
			<div className="narrow stack">
				<PageTitle title="Store unavailable">The store cannot open right now</PageTitle>
				<p>{error}</p>
				<div><button type="button" className="button button-primary" onClick={() => void refreshCatalog()}>Try again</button></div>
			</div>
		);
	}

	if (status === "loading" || session.status === "restoring") {
		return <p className="loading" role="status">Opening the store…</p>;
	}

	if (!session.villager) {
		const notice = (location.state as { notice?: string } | null)?.notice;
		return <SignInPage notice={notice} />;
	}

	if (!session.villager.onboarded && location.pathname !== "/welcome") {
		return <Navigate to="/welcome" replace />;
	}

	return (
		<Routes>
			<Route path="/" element={<HomePage />} />
			<Route path="/welcome" element={<WelcomePage />} />
			<Route path="/search" element={<SearchPage />} />
			<Route path="/product/:id" element={<ProductPage />} />
			<Route path="/compare" element={<ComparePage />} />
			<Route path="/cart" element={<CartPage />} />
			<Route path="/checkout" element={<CheckoutPage />} />
			<Route path="/checkout/success" element={<PaymentSuccessPage />} />
			<Route path="/checkout/cancel" element={<PaymentCancelPage />} />
			<Route path="/profile" element={<ProfilePage />} />
			<Route path="/my-data" element={<MyDataPage />} />
			<Route path="*" element={<NotFoundPage />} />
		</Routes>
	);
}

export function Providers({ children, store }: { children: ReactNode; store?: StoreApi }) {
	return (
		<AnnouncerProvider>
			<StoreProvider store={store}>
				<SessionProvider>
					<EventsProvider>
						<CartProvider>
							<CompareProvider>{children}</CompareProvider>
						</CartProvider>
					</EventsProvider>
				</SessionProvider>
			</StoreProvider>
		</AnnouncerProvider>
	);
}

export function AppContent() {
	return (
		<Layout>
			<Screen />
		</Layout>
	);
}

export function App() {
	return (
		<BrowserRouter>
			<Providers>
				<AppContent />
			</Providers>
		</BrowserRouter>
	);
}
