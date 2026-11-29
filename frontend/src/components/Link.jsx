import { Link as RouterLink } from "react-router-dom";

// Every in-app link moves between pages inside a view transition (lib/transition.js).
export default function Link(props) {
  return <RouterLink viewTransition {...props} />;
}
