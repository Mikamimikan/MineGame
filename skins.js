(() => {

    const skins = {

        pawn: {
            name: "PAWN",
            body: `
                <circle cx="50" cy="23" r="12"/>
                <path d="M39 38 Q50 32 61 38
                    L70 57 L62 62 L58 49
                    L60 70 L69 89 H31
                    L40 70 L42 49 L38 62
                    L30 57 Z"/>
            `
        },

        knight: {
            name: "KNIGHT",
            body: `
                <path d="M35 30 L38 12 L58 8
                    L67 23 L63 34 L37 34 Z"/>

                <path d="M33 42 L44 36 H57
                    L70 42 L76 57 L65 64
                    L61 52 L63 75 L70 89
                    H30 L37 75 L39 52
                    L35 64 L24 57 Z"/>

                <path d="M39 23 H63 L59 28
                    H42 Z" fill="#39343a"/>

                <path d="M50 43 L60 48 L57 66
                    L50 73 L43 66 L40 48 Z"
                    fill="#aaa19a"/>
            `
        },

        reaper: {
            name: "REAPER",
            body: `
                <path d="M31 33 Q30 13 50 5
                    Q70 13 69 33 L60 42 H40 Z"/>

                <path d="M38 30 L43 19 H57
                    L62 30 L56 37 H44 Z"
                    fill="#39343a"/>

                <path d="M39 39 L27 54 L35 65
                    L39 58 L24 89 H76 L61 58
                    L65 65 L73 54 L61 39
                    L50 47 Z"/>

                <path d="M50 49 L45 82
                    M50 49 L55 82"
                    fill="none"/>
            `
        }

    };

    function character(id = "pawn") {

        const skin = skins[id] || skins.pawn;

        return `
            <svg class="character-piece"
                 viewBox="0 0 100 110"
                 xmlns="http://www.w3.org/2000/svg"
                 aria-hidden="true">

                <ellipse cx="50" cy="99"
                         rx="32" ry="5"
                         fill="#080709"/>

                <g fill="#e5dfd4"
                   stroke="#938b84"
                   stroke-width="1.5"
                   stroke-linejoin="round">

                    ${skin.body}

                    <path d="M29 88 H71
                        L77 97 H23 Z"/>

                </g>

            </svg>
        `;
    }

    function mine() {

        return `
            <svg class="mine-piece"
                 viewBox="0 0 100 100"
                 xmlns="http://www.w3.org/2000/svg"
                 aria-hidden="true">

                <ellipse cx="50" cy="72"
                         rx="39" ry="13"
                         fill="#09080a"/>

                <path d="M12 48 V61
                    C12 82 88 82 88 61 V48"
                    fill="#27242a"
                    stroke="#81747a"
                    stroke-width="2"/>

                <ellipse cx="50" cy="48"
                         rx="38" ry="20"
                         fill="#484148"
                         stroke="#94848b"
                         stroke-width="2"/>

                <ellipse cx="50" cy="48"
                         rx="28" ry="14"
                         fill="#231c22"
                         stroke="#b53b43"
                         stroke-width="3"/>

                <ellipse class="mine-light"
                         cx="50" cy="48"
                         rx="12" ry="7"
                         fill="#ef555e"/>

                <ellipse cx="50" cy="46"
                         rx="6" ry="3"
                         fill="#ffb4a3"/>

            </svg>
        `;
    }

    function explosion() {

        return `
            <div class="blast-effect">

                <div class="blast-core"></div>

                <div class="blast-ring"></div>

                ${Array.from(
                    { length: 12 },
                    (_, i) => `
                        <i class="blast-spark"
                           style="--angle:${i * 30}deg">
                        </i>
                    `
                ).join("")}

            </div>
        `;
    }

    window.MineSkins = {

        characters: skins,

        character,

        mine,

        explosion

    };

})();