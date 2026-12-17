/**
 * Code points XML 1.0 forbids anywhere in a document, even in CDATA or as a character reference
 * (https://www.w3.org/TR/xml/#charsets): most C0 controls, lone surrogates, U+FFFE and U+FFFF.
 */
export const notXmlChar = /[^\t\n\r\u{20}-\u{D7FF}\u{E000}-\u{FFFD}\u{10000}-\u{10FFFF}]/gv;

const HEX = 16;

/**
 * A character's code point as Unicode writes it after `U+`.
 *
 * @param char - one character
 * @returns its code point in uppercase hexadecimal, without a prefix
 */
export const codePointHex = (char: string): string =>
    char.codePointAt(0)!.toString(HEX).toUpperCase();

/**
 * Text for an XML document (the feed, a cover's SVG), as element content or an attribute value.
 *
 * @param text - any text
 * @returns it, with `&`, quotes and angle brackets as character references
 * @throws {Error} when the text has characters XML can't represent at all
 */
export const escapeXml = (text: string): string => {
    const invalid = text.match(notXmlChar);
    if (invalid) {
        const codePoints = invalid.map(char => `U+${codePointHex(char)}`).join(', ');
        throw new Error(
            `${JSON.stringify(text)} has characters XML can't represent: ${codePoints}`
        );
    }
    // `&` first: TypeScript rejects any character before it in a `v`-flag class. Sort the class once it
    // doesn't (microsoft/TypeScript#62707)
    // eslint-disable-next-line regexp/sort-character-class-elements -- TypeScript rejects the sorted order, see above
    return text.replaceAll(/[&"'<>]/gv, char => `&#${char.codePointAt(0)!};`);
};
