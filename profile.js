(() => {

    const STORAGE_KEY = "mine-mind-profile";

    const defaults = {
        name: "PLAYER",
        skin: "pawn"
    };

    function normalize(data) {

        return {

            name:
                String(data?.name || "PLAYER")
                    .trim()
                    .slice(0, 16) || "PLAYER",

            skin:
                Object.hasOwn(
                    MineSkins.characters,
                    data?.skin
                )
                    ? data.skin
                    : "pawn"

        };
    }

    function load() {

        try {

            return normalize(
                JSON.parse(
                    localStorage.getItem(STORAGE_KEY)
                ) || defaults
            );

        } catch {

            return { ...defaults };

        }
    }

    let profile = load();

    let selectedSkin = profile.skin;

    const dialog = document.createElement("dialog");

    dialog.id = "profileDialog";

    dialog.innerHTML = `

        <h2>PROFILE</h2>

        <p>プレイヤー名 / PLAYER NAME</p>

        <input id="profileName"
               maxlength="16"
               autocomplete="off">

        <p>キャラクター / CHARACTER</p>

        <div class="skin-options"
             id="skinOptions">
        </div>

        <p>RATE : UNRANKED</p>

        <button id="profileSave"
                type="button">
            SAVE
        </button>

        <button id="profileCancel"
                type="button">
            CANCEL
        </button>

    `;

    document.body.appendChild(dialog);

    const nameInput =
        document.getElementById("profileName");

    const options =
        document.getElementById("skinOptions");

    function renderOptions() {

        options.replaceChildren();

        for (const [id, skin] of Object.entries(
            MineSkins.characters
        )) {

            const button =
                document.createElement("button");

            button.type = "button";

            button.className = "skin-option";

            button.classList.toggle(
                "selected",
                selectedSkin === id
            );

            button.innerHTML = `
                ${MineSkins.character(id)}
                <span>${skin.name}</span>
            `;

            button.onclick = () => {

                selectedSkin = id;

                renderOptions();

            };

            options.appendChild(button);

        }
    }

    function open() {

        nameInput.value = profile.name;

        selectedSkin = profile.skin;

        renderOptions();

        dialog.showModal();

    }

    document.getElementById(
        "settingsButton"
    ).onclick = open;

    document.getElementById(
        "profileCancel"
    ).onclick = () => {

        dialog.close();

    };

    document.getElementById(
        "profileSave"
    ).onclick = () => {

        profile = normalize({

            name: nameInput.value,

            skin: selectedSkin

        });

        try {

            localStorage.setItem(
                STORAGE_KEY,
                JSON.stringify(profile)
            );

        } catch {

            alert(
                "設定をブラウザに保存できませんでした"
            );

        }

        window.dispatchEvent(
            new CustomEvent(
                "mine-profile-change",
                {
                    detail: { ...profile }
                }
            )
        );

        dialog.close();

    };

    window.MineProfile = {

        get() {

            return { ...profile };

        },

        normalize,

        open

    };

})();