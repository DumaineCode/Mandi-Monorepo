/**
 * Rendered for every /account sub-route on a hard load (a link from an email,
 * a refresh). Without it Next.js has no match for this slot on, e.g.,
 * /account/orders and answers 404, even though the layout would show the
 * dashboard to a signed-in customer.
 */
export { default } from "./page"
