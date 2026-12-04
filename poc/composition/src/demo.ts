/**
 * The scrubber in the page's technical section: a second, small instance of the same scene, drawn
 * at whatever moment the visitor picks. It shows the claim the section makes, that every medium is
 * the one function of time, without a second code path. Built only when the section comes near the
 * screen, so a visitor who never scrolls there pays nothing for it.
 */
import type { Build, Built } from "./kit.ts";
import { shapeOf } from "./shape.ts";
import type { SceneData } from "./types.ts";
import { chooseImage, element, readScene } from "./web.ts";

/**
 * "Play video" puts an exported MP4 in place of its still. The file is fetched whole and played from
 * memory, so players that ask for byte ranges work on a host that does not answer them. Without
 * JavaScript the buttons stay hidden and the download links remain.
 */
function startPlayers(): void {
  for (const button of document.querySelectorAll<HTMLButtonElement>("button.play")) {
    button.hidden = false;
    button.addEventListener("click", () => {
      const frame = button.closest("figure")?.querySelector(".frame");
      const source = button.dataset["video"];
      if (!(frame instanceof HTMLElement) || source === undefined) return;
      button.disabled = true;
      button.textContent = "Loading video";
      const load = async (): Promise<void> => {
        const response = await fetch(source);
        if (!response.ok) throw new Error(`${source}: ${String(response.status)}`);
        const video = document.createElement("video");
        Object.assign(video, { controls: true, muted: true, playsInline: true, autoplay: true, loop: !matchMedia("(prefers-reduced-motion: reduce)").matches });
        video.src = URL.createObjectURL(await response.blob());
        video.setAttribute("aria-label", frame.querySelector("img")?.alt ?? "Exported video");
        frame.replaceChildren(video);
        video.focus();
        button.remove();
      };
      load().catch((error: unknown) => {
        button.textContent = "Video could not be loaded";
        console.error(error);
      });
    });
  }
}

export function startDemo(build: Build): void {
  startPlayers();
  const found = document.querySelector(".demo-stage");
  // A page exported without the technical section has nothing to scrub.
  if (!(found instanceof HTMLElement)) return;
  const host: HTMLElement = found;
  const range = element("#demo-t", HTMLInputElement);
  const readout = element("#demo-readout", HTMLOutputElement);
  const web = readScene();
  let scene: Built | undefined;
  let size = "";

  const show = (): void => {
    const t = Number(range.value);
    scene?.seek(t);
    readout.value = `t = ${t.toFixed(1)} s`;
  };

  async function rebuild(): Promise<void> {
    const w = host.clientWidth;
    const h = host.clientHeight;
    const key = `${String(w)}x${String(h)}`;
    if (key === size || w === 0 || h === 0) return;
    size = key;
    const art = web.art[shapeOf(w, h)];
    const imageUrl = await chooseImage(art);
    const data: SceneData = {
      ...web.scene,
      format: { width: w, height: h },
      imageUrl,
      focus: art.focus,
      medium: "web",
      ...(art.light === undefined ? {} : { light: art.light }),
    };
    host.replaceChildren();
    scene = build(data, art.aspect, host);
    show();
  }

  const fail = (error: unknown): void => {
    host.closest("figure")?.setAttribute("hidden", "");
    console.error(error);
  };
  range.max = String(web.scene.lengthS);
  range.value = range.max;
  range.addEventListener("input", show);
  const near = new IntersectionObserver((entries) => {
    if (!entries.some((e) => e.isIntersecting)) return;
    near.disconnect();
    new ResizeObserver(() => { rebuild().catch(fail); }).observe(host);
  }, { rootMargin: "50% 0px" });
  near.observe(host);
}
