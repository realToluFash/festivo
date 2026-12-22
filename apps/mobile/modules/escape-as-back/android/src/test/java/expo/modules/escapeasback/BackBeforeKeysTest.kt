package expo.modules.escapeasback

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class BackBeforeKeysTest {
  private val tap = 10_000L

  private fun back(
    pressed: Boolean = true,
    at: Long = tap + 300,
    keysUp: Boolean = true,
    asks: Boolean = true,
    takenToScreen: Boolean = false,
  ) = backBeforeKeys(pressed, at, keysUp, asks, tap, takenToScreen)

  @Test
  fun `takes a Back pressed hard after a tap while the keys are up and the screen asks`() {
    assertTrue(back())
  }

  @Test
  fun `leaves the Back to the keys when the screen does not ask`() {
    assertFalse(back(asks = false))
  }

  @Test
  fun `leaves the Back to the keys when they are down`() {
    assertFalse(back(keysUp = false))
  }

  @Test
  fun `leaves a Back pressed long after the tap to the keys`() {
    assertFalse(back(at = tap + LATE))
  }

  @Test
  fun `leaves a release or a repeat it did not take to the keys`() {
    assertFalse(back(pressed = false))
  }

  @Test
  fun `keeps the release of a Back it took`() {
    assertTrue(back(pressed = false, keysUp = false, asks = false, at = tap + 5 * LATE, takenToScreen = true))
  }

  @Test
  fun `delivers a held Back before the release window ends`() {
    assertTrue(heldBackDue(at = tap, now = tap + LATE - 1))
  }

  @Test
  fun `drops a held Back at the end of the release window`() {
    assertFalse(heldBackDue(at = tap, now = tap + LATE))
  }

  @Test
  fun `delivers nothing when no Back was held`() {
    assertFalse(heldBackDue(at = NEVER, now = tap))
  }

  @Test
  fun `leaves time to commit before Back expires even when JS starts the hide late`() {
    val deadline = keysHideDeadline(choseAt = tap, now = tap + 347)
    assertEquals(tap + LATE - SETTLE, deadline)
    assertTrue(heldBackDue(at = tap + 1, now = deadline + SETTLE))
  }

  @Test
  fun `bounds the hide from the request when no native choice was seen`() {
    assertEquals(tap + LATE - SETTLE, keysHideDeadline(choseAt = NEVER, now = tap))
  }

  @Test
  fun `holds a Back that comes within the window after a choice while the screen asks`() {
    assertEquals(AfterChoice.HOLD, backAfterChoice(asks = true, at = tap + LATE - 1, choseAt = tap))
  }

  @Test
  fun `passes on a Back that comes at the end of the window after a choice`() {
    assertEquals(AfterChoice.PASS, backAfterChoice(asks = true, at = tap + LATE, choseAt = tap))
  }

  @Test
  fun `passes on a Back after a choice where the screen does not ask`() {
    assertEquals(AfterChoice.PASS, backAfterChoice(asks = false, at = tap + 300, choseAt = tap))
  }

  @Test
  fun `passes on a Back when no choice was made`() {
    assertEquals(AfterChoice.PASS, backAfterChoice(asks = true, at = tap + 300, choseAt = NEVER))
  }

  @Test
  fun `holds one Back for a choice and passes the next`() {
    val choice = LastChoice()
    choice.chose(tap)
    assertTrue(choice.holdsBack(asks = true, now = tap + 200))
    assertFalse(choice.holdsBack(asks = true, now = tap + 300))
    choice.chose(tap + 400)
    assertTrue(choice.holdsBack(asks = true, now = tap + 500))
  }

  @Test
  fun `passes a Back once another tap has ended the choice`() {
    val choice = LastChoice()
    choice.chose(tap)
    choice.forget()
    assertFalse(choice.holdsBack(asks = true, now = tap + 200))
  }
}
