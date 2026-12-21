package expo.modules.escapeasback

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class ChoiceTapTest {
  private val tap = ChoiceTap(slop = 8f)

  private fun press(
    onChoice: Boolean = true,
    keysUp: Boolean = true,
    asks: Boolean = true,
    path: List<Pair<Float, Float>> = emptyList(),
    lift: Pair<Float, Float> = 100f to 200f,
    liftOnChoice: Boolean = onChoice,
  ): Boolean {
    tap.down(100f, 200f, onChoice, keysUp, asks)
    path.forEach { (x, y) -> tap.moved(x, y) }
    return tap.up(lift.first, lift.second, liftOnChoice, keysUp, asks)
  }

  @Test
  fun `hides the keys on a tap on a choice while they are up and the screen asks`() {
    assertTrue(press())
  }

  @Test
  fun `hides them on a tap that wobbles within the slop`() {
    assertTrue(press(path = listOf(104f to 203f), lift = 103f to 205f))
  }

  @Test
  fun `keeps the keys for a tap on anything that carries no choice mark`() {
    assertFalse(press(onChoice = false))
  }

  @Test
  fun `keeps them for a drag across the choices with no choice made`() {
    assertFalse(press(path = listOf(100f to 230f, 100f to 280f), lift = 100f to 300f))
  }

  @Test
  fun `keeps them for a drag that comes back to where it went down`() {
    assertFalse(press(path = listOf(100f to 260f), lift = 100f to 201f))
  }

  @Test
  fun `keeps them for a drag, and for the edge swipe after it`() {
    assertFalse(press(path = listOf(100f to 260f), lift = 100f to 300f))
    tap.drop()
    assertFalse(tap.up(0f, 400f, onChoice = false, keysUp = true, asks = true))
  }

  @Test
  fun `keeps them when the touch is cancelled or a second pointer comes down`() {
    tap.down(100f, 200f, onChoice = true, keysUp = true, asks = true)
    tap.drop()
    assertFalse(tap.up(100f, 200f, onChoice = true, keysUp = true, asks = true))
  }

  @Test
  fun `keeps them when the lift lands off the choice`() {
    assertFalse(press(liftOnChoice = false))
  }

  @Test
  fun `does nothing while the keys are down`() {
    assertFalse(press(keysUp = false))
  }

  @Test
  fun `does nothing where the screen does not ask`() {
    assertFalse(press(asks = false))
  }

  @Test
  fun `forgets a choice once the tap is done`() {
    assertTrue(press())
    assertFalse(tap.up(100f, 200f, onChoice = true, keysUp = true, asks = true))
  }
}
