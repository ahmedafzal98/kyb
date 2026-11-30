/** Every content page, in the order they are listed. One file per page. */
import { audience as accountants } from "./audiences/accountants";
import { audience as freelancers } from "./audiences/freelancers";
import { audience as smallBusinesses } from "./audiences/small-businesses";
import { guide as redFlags } from "./guides/companies-house-red-flags";
import { guide as howToCheck } from "./guides/how-to-check-a-uk-company";
import { guide as whoOwns } from "./guides/who-owns-a-uk-company";

export type { ContentPage } from "./types";

export const GUIDES = [howToCheck, whoOwns, redFlags];
export const AUDIENCES = [accountants, smallBusinesses, freelancers];
