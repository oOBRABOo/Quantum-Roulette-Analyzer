import React from "react";

export function PageHeader({
  eyebrow,
  title,
  description,
  aside
}: {
  eyebrow?: string;
  title: string;
  description?: React.ReactNode;
  aside?: React.ReactNode;
}) {
  return (
    <div className="page-header">
      <div className="page-header-copy">
        {eyebrow ? <div className="eyebrow">{eyebrow}</div> : null}
        <h1 className="h1">{title}</h1>
        {description ? <p className="lead">{description}</p> : null}
      </div>
      {aside ? <div className="page-header-aside">{aside}</div> : null}
    </div>
  );
}
