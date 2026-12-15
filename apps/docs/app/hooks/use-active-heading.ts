import { useEffect, useState } from "react";

export const useActiveHeading = (ids: Array<string>): string => {
  const [activeId, setActiveId] = useState("");

  useEffect(() => {
    if (!ids.length) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const current = entries.find((entry) => entry.isIntersecting);

        if (current) setActiveId(current.target.id);
      },
      { rootMargin: "-80px 0px -80% 0px" },
    );

    for (const id of ids) {
      const heading = document.getElementById(id);

      if (heading) observer.observe(heading);
    }

    // Short final sections can't scroll all the way to the sticky header.
    const atEnd = () => {
      if (
        window.scrollY > 0 &&
        window.scrollY + window.innerHeight >=
          document.documentElement.scrollHeight - 1
      ) {
        const focused = document.activeElement?.id;

        setActiveId(
          focused && ids.includes(focused) ? focused : (ids.at(-1) ?? ""),
        );
      }
    };

    window.addEventListener("scrollend", atEnd);

    return () => {
      observer.disconnect();
      window.removeEventListener("scrollend", atEnd);
    };
  }, [ids]);

  return activeId;
};
